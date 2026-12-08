"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { ColumnFiltersState } from "@tanstack/react-table";
import {
  getPricingRangePage,
  pricingRangeFilterKeys,
  type PricingRangePage,
  type PricingRangePageFilters,
} from "@/app/api/pricing-ranges.api";
import { DataTable, type DataTableFilter } from "@/components/data-table";
import { Button } from "@/components/ui/button";
import { getPricingRangeColumns } from "./columns-pricing-ranges";

type PageRequest = { page: number; filters: PricingRangePageFilters; debounce?: boolean };
const pageStorageKey = "pricing-ranges:page";

function restorePage(filters: PricingRangePageFilters) {
  try {
    const saved = window.sessionStorage.getItem(pageStorageKey);
    if (!saved) return 1;
    const { page, filters: savedFilters } = JSON.parse(saved);
    if (!savedFilters || !pricingRangeFilterKeys.every((key) => filters[key] === savedFilters[key])) return 1;
    return Number.isSafeInteger(page) && page > 0 ? page : 1;
  } catch {
    return 1;
  }
}

export function PricingRangesClient() {
  const [request, setRequest] = useState<PageRequest | null>(null);
  const [result, setResult] = useState<{ request: PageRequest; data: PricingRangePage } | null>(null);
  const [failure, setFailure] = useState<{ request: PageRequest; message: string } | null>(null);

  const changeFilters = useCallback((columns: ColumnFiltersState) => {
    const filters: PricingRangePageFilters = {};
    for (const key of pricingRangeFilterKeys) {
      const value = columns.find((column) => column.id === key)?.value;
      if (typeof value !== "string") continue;
      const search = key === "id" ? value.trim() : value;
      if (search) filters[key] = search;
    }
    setRequest((current) => {
      if (!current) return { filters, page: restorePage(filters) };
      if (pricingRangeFilterKeys.every((key) => filters[key] === current.filters[key])) return current;
      return { filters, page: 1, debounce: true };
    });
  }, []);

  const changePage = (page: number) => {
    setRequest((current) => current && { filters: current.filters, page });
  };
  const reload = useCallback(() => {
    setRequest((current) => current && { filters: current.filters, page: current.page });
  }, []);

  useEffect(() => {
    if (!request) return;
    let obsolete = false;
    const timer = window.setTimeout(async () => {
      try {
        const data = await getPricingRangePage(request.page, request.filters);
        if (obsolete) return;
        setResult({ request, data });
        setFailure(null);
        try {
          window.sessionStorage.setItem(pageStorageKey, JSON.stringify({ page: data.page, filters: request.filters }));
        } catch {
          // Browsing still works when storage is unavailable.
        }
      } catch (error) {
        if (!obsolete) setFailure({ request, message: error instanceof Error ? error.message : "Could not load pricing ranges." });
      }
    }, request.debounce ? 200 : 0);
    return () => {
      obsolete = true;
      window.clearTimeout(timer);
    };
  }, [request]);

  const columns = useMemo(() => getPricingRangeColumns(reload), [reload]);
  const data = result?.data;
  const error = failure && failure.request === request ? failure.message : undefined;
  const loaded = result !== null && result.request === request;
  const selectFilter = (columnId: keyof PricingRangePage["facets"], allLabel: string): DataTableFilter => {
    const values = new Set(data?.facets[columnId]);
    const selected = request?.filters[columnId];
    if (selected) values.add(selected);
    return { columnId, type: "select", allLabel, options: Array.from(values, (value) => ({ value, label: value })) };
  };
  const filters: DataTableFilter[] = [
    { columnId: "id", type: "text", placeholder: "Filter range #..." },
    selectFilter("productName", "All products"),
    selectFilter("brandName", "All brands"),
    { columnId: "systemName", type: "text", placeholder: "Filter system..." },
    selectFilter("configConf", "All configurations"),
    { columnId: "code", type: "text", placeholder: "Filter code..." },
    { columnId: "crystalNames", type: "text", placeholder: "Filter crystal..." },
    selectFilter("status", "All statuses"),
  ];
  return (
    <>
      <DataTable
        columns={columns}
        data={loaded ? result.data.items : []}
        filters={filters}
        filterPlacement="header"
        collapsibleFilters
        filterStorageKey="pricing-ranges"
        onFiltersChange={changeFilters}
        serverPagination={{
          page: data?.page ?? 1,
          pageSize: data?.pageSize ?? 50,
          total: data?.total ?? 0,
          totalUnfiltered: data?.totalUnfiltered ?? 0,
          loading: !loaded && !error,
          error,
          onPageChange: changePage,
        }}
      />
      {error && <Button variant="outline" onClick={reload}>Retry</Button>}
    </>
  );
}
