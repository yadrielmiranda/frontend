"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  cancelEstimateFulfillment, getEstimateFulfillment, saveEstimateFulfillment,
  type SaveEstimateFulfillment,
} from "@/app/api/estimate-fulfillment.api";
import type { FulfillmentState } from "./estimate-fulfillment-policy";
export { canManageEstimateFulfillment } from "./estimate-fulfillment-policy";

export function useEstimateFulfillment(estimateId: number | null, refreshKey: string) {
  const key = `${estimateId ?? "none"}:${refreshKey}`;
  const latest = useRef(key);
  latest.current = key;
  const generation = useRef(0);
  const saving = useRef(false);
  const mounted = useRef(true);
  const [stored, setStored] = useState<{ key: string; state: FulfillmentState } | null>(null);
  const state: FulfillmentState | undefined = estimateId === null ? undefined
    : stored?.key === key ? stored.state : { data: null, loading: true, saving: false, error: false };

  const refresh = useCallback(async () => {
    if (estimateId === null) return;
    const request = ++generation.current;
    setStored(previous => ({ key, state: { data: previous?.key === key ? previous.state.data : null,
      loading: true, saving: false, error: false } }));
    try {
      const data = await getEstimateFulfillment(estimateId);
      if (mounted.current && latest.current === key && request === generation.current) {
        setStored({ key, state: { data, loading: false, saving: false, error: false } });
      }
    } catch {
      if (mounted.current && latest.current === key && request === generation.current) {
        setStored(previous => ({ key, state: { data: previous?.key === key ? previous.state.data : null,
          loading: false, saving: false, error: true } }));
      }
    }
  }, [estimateId, key]);

  useEffect(() => {
    mounted.current = true;
    const requests = generation;
    void refresh();
    return () => { mounted.current = false; requests.current++; };
  }, [refresh]);

  const update = async (selection: SaveEstimateFulfillment | null) => {
    if (estimateId === null || !state?.data?.eligible || state.data.locked || state.error || state.loading || state.saving || saving.current) return null;
    const previous = state.data;
    if (previous.choice === "INSTALLATION" || (!selection && (!previous.choice || !previous.revision))) return null;
    saving.current = true;
    const request = ++generation.current;
    setStored({ key, state: { data: previous, loading: false, saving: true, error: false } });
    try {
      const data = selection
        ? await saveEstimateFulfillment(estimateId, selection)
        : await cancelEstimateFulfillment(estimateId, previous.revision!);
      if (!mounted.current || latest.current !== key || request !== generation.current) return null;
      setStored({ key, state: { data, loading: false, saving: false, error: false } });
      return data;
    } catch (error) {
      if (mounted.current && latest.current === key && request === generation.current) {
        setStored({ key, state: { data: previous, loading: false, saving: false, error: false } });
      }
      throw error;
    } finally {
      saving.current = false;
    }
  };
  return { state, refresh, save: (selection: SaveEstimateFulfillment) => update(selection), cancel: () => update(null) };
}
