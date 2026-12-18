// src/app/settings/(write)/global-parameters/columns.tsx
"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import type { GlobalParameter } from "@/lib/types";
import { updateGlobalParameter } from "@/app/api/global-parameters.api";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Check, Loader2 } from "lucide-react";

const materialOnlyThresholdKey = "MATERIAL_ONLY_UPFRONT_THRESHOLD";

function EditableValueCell({ parameter }: { parameter: GlobalParameter }) {
  const router = useRouter();
  const isMaterialOnlyThreshold = parameter.key === materialOnlyThresholdKey;
  const isRate = parameter.key === "SALES_TAX" || parameter.key === "CARD_SURCHARGE_PERCENT";
  const initialDisplayValue = isRate ? parameter.percent ?? "" : String(parameter.value);

  const [value, setValue] = useState(initialDisplayValue);
  const previousInitialDisplayValue = useRef(initialDisplayValue);
  const edits = useRef(0);
  const [isLoading, setIsLoading] = useState(false);
  const saveDisabled = isLoading || (isRate && parameter.percent == null);

  useEffect(() => {
    const previousInitial = previousInitialDisplayValue.current;
    setValue((currentValue) =>
      currentValue === previousInitial ? initialDisplayValue : currentValue,
    );
    previousInitialDisplayValue.current = initialDisplayValue;
  }, [initialDisplayValue]);

  const handleSave = async () => {
    if (saveDisabled) return;
    if (isMaterialOnlyThreshold && (
      !/^\d+(?:\.\d{1,2})?$/.test(value.trim()) ||
      !Number.isFinite(Number(value)) || Number(value) > 999999.99
    )) {
      toast.error("Enter a USD amount from 0 to 999,999.99 with at most two decimal places. Set 0 to disable.");
      return;
    }
    if (isRate ? !/^[+-]?(?:\d*\.)?\d+$/.test(value.trim()) : Number.isNaN(parseFloat(value))) {
      toast.error("Invalid value. Please enter a number.");
      return;
    }

    const submittedEdit = edits.current;
    setIsLoading(true);
    try {
      const saved = await updateGlobalParameter(parameter.key,
        isRate ? { percent: value.trim() } : { value: String(parseFloat(value)) });
      if (isRate && saved.percent != null) {
        // Use the confirmed rate without overwriting edits made during the request.
        previousInitialDisplayValue.current = saved.percent;
        if (submittedEdit === edits.current) setValue(saved.percent);
      }
      toast.success(`Parameter '${parameter.key}' updated successfully.`);
      router.refresh();
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="flex items-center gap-2 max-w-[280px]">
      <Input
        type="number"
        step="0.01"
        min={isMaterialOnlyThreshold ? "0" : undefined}
        max={isMaterialOnlyThreshold ? "999999.99" : undefined}
        aria-label={parameter.key}
        value={value}
        onChange={(e) => {
          edits.current++;
          setValue(e.target.value);
        }}
        className="w-32"
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            handleSave();
          }
        }}
      />

      {parameter.unit && <span className="text-gray-500">{parameter.unit}</span>}

      <Button
        size="icon"
        variant="ghost"
        onClick={handleSave}
        disabled={saveDisabled}
        className="h-8 w-8"
        aria-label={`Save ${parameter.key}`}
      >
        {isLoading ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <Check className="h-4 w-4" />
        )}
      </Button>
    </div>
  );
}

export const columns: ColumnDef<GlobalParameter>[] = [
  {
    accessorKey: "key",
    header: "Parameter",
    cell: ({ row }) => (
      <div className="font-mono bg-gray-100 px-2 py-1 rounded dark:bg-gray-800">
        {row.original.key}
      </div>
    ),
  },
  {
    accessorKey: "description",
    header: "Description",
  },
  {
    accessorKey: "value",
    header: "Value",
    cell: ({ row }) => <EditableValueCell key={row.original.key} parameter={row.original} />,
  },
  {
    accessorKey: "updatedAt",
    header: "Last Updated",
    cell: ({ row }) => new Date(row.original.updatedAt).toLocaleString("en-US"),
  },
];
