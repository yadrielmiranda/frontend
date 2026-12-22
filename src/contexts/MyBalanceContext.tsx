"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { getMyBalance, saveBalanceVisibility, type MyBalance } from "@/app/api/my-balance.api";
import { useAuth } from "@/contexts/AuthContext";

type BalanceState = {
  balance: MyBalance | null;
  loading: boolean;
  error: boolean;
  refresh: () => void;
  visibility: "saving" | "retryHide" | "retryShow" | null;
  setHidden: (hidden: boolean) => Promise<void>;
};

const MyBalanceContext = createContext<BalanceState>({
  balance: null, loading: false, error: false, refresh: () => {},
  visibility: null, setHidden: async () => {},
});

export const useMyBalance = () => useContext(MyBalanceContext);

export function MyBalanceProvider({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  const { user, isAuthenticated, isLoading, notifications } = useAuth();
  const pathname = usePathname();
  const account = enabled && isAuthenticated && user?.role?.name && user.role.name !== "technician"
    ? [user.id, user.role.name, user.dealerMode, user.dealerLevel, user.parentDealerId, user.networkSalesBlocked].join(":")
    : null;
  const [result, setResult] = useState<{
    account: string; balance: MyBalance | null; balancePage: boolean; revision: number;
  } | null>(null);
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision(value => value + 1), []);
  const [change, setChange] = useState<{ account: string; status: BalanceState["visibility"] } | null>(null);
  const visibility = change?.account === account ? change.status : null;
  const savedVersion = useRef(0);
  async function setHidden(hidden: boolean) {
    if (!account || visibility === "saving") return;
    const request = { account, status: "saving" } as const;
    setChange(request);
    try {
      const saved = await saveBalanceVisibility(hidden);
      if (saved.hidden !== hidden) throw new Error("Balance visibility was not saved.");
      savedVersion.current++;
      setResult(current => current?.account === account && current.balance?.visible
        ? { ...current, balance: { ...current.balance, hidden } } : current);
      setChange(current => current === request ? null : current);
    } catch (error) {
      // Never reveal the amount on a failed save, even if the next refresh reports it as visible.
      setChange(current => current === request ? { account, status: hidden ? "retryHide" : "retryShow" } : current);
      throw error;
    }
  }
  const latestNotice = notifications[0]?.id;
  const balancePage = pathname === "/my-balance";
  const checkout = pathname.startsWith("/checkout/");

  useEffect(() => {
    if (!account) {
      setResult(null);
      setChange(null);
      return;
    }
    let active = true;
    // Coalesce session startup, redirects and notifications received together.
    const timer = window.setTimeout(() => {
      const version = savedVersion.current;
      getMyBalance().then(balance => {
        if (!active) return;
        // A read started before the last save must not undo the user's choice.
        if (version !== savedVersion.current) return refresh();
        setResult({ account, balance, balancePage, revision });
      }).catch(() => {
        if (!active) return;
        if (version !== savedVersion.current) return refresh();
        setResult({ account, balance: null, balancePage, revision });
      });
    }, 80);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [account, latestNotice, balancePage, checkout, revision, refresh]);

  useEffect(() => {
    if (!account) return;
    const onReturn = () => {
      if (document.visibilityState === "visible") refresh();
    };
    window.addEventListener("focus", onReturn);
    document.addEventListener("visibilitychange", onReturn);
    return () => {
      window.removeEventListener("focus", onReturn);
      document.removeEventListener("visibilitychange", onReturn);
    };
  }, [account, refresh]);

  // On entry, wait for the page summary before loading its credit history.
  const current = result?.account === account && (!balancePage || result.balancePage) ? result : null;
  return (
    <MyBalanceContext.Provider value={{
      balance: current?.balance ?? null,
      loading: isLoading || (!!account && current?.revision !== revision),
      error: current?.balance === null,
      refresh,
      visibility,
      setHidden,
    }}>
      {children}
    </MyBalanceContext.Provider>
  );
}
