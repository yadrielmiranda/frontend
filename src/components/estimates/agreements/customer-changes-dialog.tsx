"use client";

import { Eye } from "lucide-react";
import type { CustomerChangePiece, CustomerChanges } from "@/app/api/contracts.api";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter,
  DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { formatMoney } from "@/lib/formatters";

const actionLabels = { ADD: "Added", REMOVE: "Removed", UPDATE: "Updated", REPLACE: "Replaced" };

function PieceVersion({ piece, other, revised, detailed }: {
  piece: CustomerChangePiece | null;
  other: CustomerChangePiece | null;
  revised: boolean;
  detailed: boolean;
}) {
  const highlight = revised ? "font-semibold text-blue-800" : "font-semibold text-slate-900";
  return (
    <div className={revised ? "min-w-0 rounded-md bg-blue-50 p-3" : "min-w-0 rounded-md bg-slate-50 p-3"}>
      <p className={revised ? "text-xs font-semibold text-blue-700" : "text-xs font-semibold text-slate-600"}>
        {revised ? "Updated" : "Previous"}
      </p>
      {piece ? (
        <>
          <p className="mt-1 font-medium">{piece.name}</p>
          <ul className="mt-1 space-y-1 text-slate-600">
            {piece.specs.map((spec, index) => (
              <li key={index} className={other && !other.specs.includes(spec) ? highlight : undefined}>{spec}</li>
            ))}
          </ul>
          <p className="mt-2 font-medium">
            <span className={other && piece.qty !== other.qty ? highlight : undefined}>Qty {piece.qty}</span>
            {detailed && piece.unitPrice != null && (
              <span className={other && piece.unitPrice !== other.unitPrice ? highlight : undefined}>
                {" · "}{formatMoney(piece.unitPrice)} each
              </span>
            )}
          </p>
        </>
      ) : <p className="mt-1 text-slate-600">Not included</p>}
    </div>
  );
}

function chargeLabel(line: CustomerChanges["charges"][number]["before"], detailed: boolean) {
  if (!line) return "Not included";
  if (line.pending) return "Pending";
  if (!detailed) return "Included";
  return line.amount == null ? "Pending" : formatMoney(line.amount);
}

export function CustomerChangesDialog({ changes, detailed }: {
  changes: CustomerChanges;
  detailed: boolean;
}) {
  // Missing historical totals must not appear as zero-dollar quotes.
  if (![changes.previousTotal, changes.newTotal, changes.difference].every(
    amount => typeof amount === "string" && amount.trim() && Number.isFinite(Number(amount)),
  )) return null;
  const showPrices = changes.details && detailed;
  const rows = changes.charges
    .map(line => ({
      label: line.description,
      before: chargeLabel(line.before, showPrices),
      after: chargeLabel(line.after, showPrices),
    }))
    .filter(row => row.before !== row.after);
  if (changes.previousQty !== changes.newQty) {
    rows.unshift({
      label: "Pieces",
      before: String(changes.previousQty),
      after: String(changes.newQty),
    });
  }
  const difference = Number(changes.difference);
  if (!rows.length && !changes.pieces.length && difference === 0 &&
      changes.previousIncomplete === changes.newIncomplete) return null;
  const incomplete = changes.previousIncomplete || changes.newIncomplete;
  rows.push({
    label: incomplete ? "Known project total" : "Project total",
    before: formatMoney(changes.previousTotal),
    after: formatMoney(changes.newTotal),
  });

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" className="border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 hover:text-blue-800">
          <Eye aria-hidden /> View changes
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] grid-rows-[auto_minmax(0,1fr)_auto] gap-0 overflow-hidden p-0 sm:max-w-4xl print:hidden">
        <DialogHeader className="border-b py-4 pl-4 pr-12 text-left sm:pl-6">
          <DialogTitle>Review estimate changes</DialogTitle>
          <DialogDescription>
            {changes.basis === "DEPOSIT"
              ? "Compared with the estimate when you paid your installation deposit."
              : "Compared with your last signed agreement."}
          </DialogDescription>
        </DialogHeader>
        <div tabIndex={0} role="region" aria-label="Estimate changes"
          className="min-w-0 space-y-5 overflow-y-auto p-4 text-sm [overflow-wrap:anywhere] focus-visible:outline-blue-600 sm:p-6">
          <div className="space-y-2">
            <div className="overflow-hidden rounded-md border">
              <table className="w-full table-fixed text-right text-xs tabular-nums sm:text-sm">
                <thead className="bg-slate-50 text-xs text-slate-600">
                  <tr>
                    <th scope="col" className="p-2 text-left sm:px-3">Project</th>
                    <th scope="col" className="p-2 sm:px-3">Previous</th>
                    <th scope="col" className="p-2 sm:px-3">Updated</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, index) => (
                    <tr key={index} className={index === rows.length - 1 ? "border-t bg-slate-50 font-semibold" : "border-t"}>
                      <th scope="row" className="px-1 py-2 text-left font-medium sm:px-3">{row.label}</th>
                      <td className="px-1 py-2 sm:px-3">{row.before}</td>
                      <td className="px-1 py-2 font-semibold sm:px-3">{row.after}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-right font-semibold">
              {difference === 0 ? "Total unchanged" : (
                <>{difference < 0 ? "Total decrease" : "Total increase"} · {formatMoney(Math.abs(difference))}</>
              )}
            </p>
            {incomplete && (
              <p className="text-xs text-slate-600">
                {changes.previousIncomplete && changes.newIncomplete
                  ? "Both totals exclude pending charges."
                  : changes.previousIncomplete
                    ? "The previous total excludes charges that were pending at the time."
                    : "The updated total excludes pending charges."}
              </p>
            )}
          </div>
          {changes.pieces.length > 0 && (
            <div className="space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600">Piece changes</h3>
              {changes.pieces.map(({ action, before, after }, index) => (
                <div key={index} className="space-y-2 rounded-lg border p-3">
                  <h4 className="font-semibold">{actionLabels[action]}</h4>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <PieceVersion piece={before} other={after} revised={false} detailed={showPrices} />
                    <PieceVersion piece={after} other={before} revised detailed={showPrices} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
        <DialogFooter className="border-t px-4 py-3 sm:px-6">
          <DialogClose asChild><Button type="button" variant="outline">Close</Button></DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
