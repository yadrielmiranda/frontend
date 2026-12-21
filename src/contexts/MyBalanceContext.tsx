"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { getMyBalance, type MyBalance } from "@/app/api/my-balance.api";
import { useAuth } from "@/contexts/AuthContext";

type BalanceState = {
  balance: MyBalance | null;
  loading: boolean;
  error: boolean;
  refresh: () => void;
};

const MyBalanceContext = createContext<BalanceState>({
  balance: null, loading: false, error: false, refresh: () => {},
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
  const latestNotice = notifications[0]?.id;
  const balancePage = pathname === "/my-balance";
  const checkout = pathname.startsWith("/checkout/");

  useEffect(() => {
    if (!account) {
      setResult(null);
      return;
    }
    let active = true;
    // Coalesce session startup, redirects and notifications received together.
    const timer = window.setTimeout(() => {
      getMyBalance().then(balance => {
        if (active) setResult({ account, balance, balancePage, revision });
      }).catch(() => {
        if (active) setResult({ account, balance: null, balancePage, revision });
      });
    }, 80);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [account, latestNotice, balancePage, checkout, revision]);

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
    }}>
      {children}
    </MyBalanceContext.Provider>
  );
}
