"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Eye, EyeOff, RefreshCw, Wallet } from "lucide-react";
import { toast } from "sonner";
import type { MyBalance } from "@/app/api/my-balance.api";
import type { CompanyLocale } from "@/components/company/company-content";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useMyBalance } from "@/contexts/MyBalanceContext";
import { referralMoney as money } from "@/lib/referrals";

const labels = {
  en: {
    title: "My Balance", credit: "Account credit", referrals: "Referral rewards",
    withdrawals: "Withdrawals in progress", earnings: "Earnings to receive", activity: "View activity",
    hide: "Hide balance", show: "Show balance", retry: "Retry hiding balance", masked: "Balance hidden",
    failed: "Could not save your preference. Your balance is hidden here. Try again to save it for all devices.",
  },
  es: {
    title: "Mi saldo", credit: "Crédito de la cuenta", referrals: "Recompensas por referidos",
    withdrawals: "Retiros en proceso", earnings: "Ganancias por cobrar", activity: "Ver movimientos",
    hide: "Ocultar saldo", show: "Mostrar saldo", retry: "Reintentar ocultar saldo", masked: "Saldo oculto",
    failed: "No se pudo guardar tu preferencia. El saldo sigue oculto aquí. Vuelve a intentarlo para guardarla en todos tus dispositivos.",
  },
};

export function MyBalanceIndicator({ locale }: { locale: CompanyLocale }) {
  const { balance, refresh } = useMyBalance();
  if (!balance?.visible || !(Number(balance.total) > 0)) return null;
  return <BalancePopover balance={balance} locale={locale} refresh={refresh} />;
}

function BalancePopover({ balance, locale, refresh }: {
  balance: Extract<MyBalance, { visible: true }>;
  locale: CompanyLocale;
  refresh: () => void;
}) {
  const [open, setOpen] = useState(false);
  const { visibility, setHidden } = useMyBalance();
  const copy = labels[locale];
  const hidden = balance.hidden !== false || visibility !== null;
  const retry = visibility === "retryHide";
  const action = retry ? copy.retry : hidden ? copy.show : copy.hide;
  const Icon = retry ? RefreshCw : hidden ? Eye : EyeOff;
  const total = hidden ? "****" : money(balance.total);
  const rows = [
    { label: copy.credit, amount: balance.credit?.available },
    { label: copy.referrals, amount: balance.referrals?.available },
    { label: copy.withdrawals, amount: balance.referrals?.reserved },
    { label: copy.earnings, amount: balance.earnings?.payable },
  ];

  return (
    <Popover open={open} onOpenChange={next => {
      setOpen(next);
      if (next) refresh();
    }}>
      <div className="inline-flex h-8 items-center rounded-full bg-emerald-400/15 text-emerald-200 ring-1 ring-inset ring-emerald-300/30 print:hidden">
        <PopoverTrigger
          data-my-balance
          aria-label={copy.title + " · " + (hidden ? copy.masked : total)}
          className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center gap-1.5 rounded-l-full px-1.5 text-xs font-semibold tabular-nums hover:text-white focus-visible:outline-2 focus-visible:outline-white sm:pr-2 sm:pl-3 sm:text-sm"
        >
          <Wallet aria-hidden="true" className={total.length > 11 ? "size-4" : "hidden size-4 sm:block"} />
          <span className={hidden ? "pt-1 tracking-widest" : total.length > 11
            ? "hidden md:max-xl:inline min-[1640px]:inline" : undefined}>{total}</span>
        </PopoverTrigger>
        <span aria-hidden="true" className="h-4 w-px bg-emerald-300/30" />
        <button type="button" data-balance-visibility aria-label={action} title={action}
          disabled={visibility === "saving"} aria-busy={visibility === "saving"}
          onClick={() => setHidden(retry || !hidden).catch(() => toast.error(copy.failed))}
          className="inline-flex h-11 w-8 cursor-pointer items-center justify-center rounded-r-full pr-0.5 hover:text-white focus-visible:outline-2 focus-visible:outline-white disabled:cursor-wait disabled:opacity-60 sm:w-9">
          <Icon aria-hidden="true" className="size-4" />
        </button>
      </div>
      <PopoverContent lang={locale} aria-label={copy.title} align="end" sideOffset={8} collisionPadding={10}
        className="max-h-[var(--radix-popover-content-available-height)] w-80 max-w-[calc(100vw-20px)] overflow-y-auto rounded-2xl p-0 shadow-xl print:hidden">
        <div className="border-b bg-emerald-50 px-4 py-3 text-emerald-950">
          <p className="text-sm font-medium">{copy.title}</p>
          <p className="text-2xl font-bold tabular-nums [overflow-wrap:anywhere]">{total}</p>
        </div>
        <dl className="space-y-3 p-4 text-sm">
          {rows.map(({ label, amount }) => amount && Number(amount) > 0 ? (
            <div key={label} className="flex flex-wrap items-baseline justify-between gap-x-3">
              <dt className="text-slate-600">{label}</dt>
              <dd className="ml-auto font-semibold text-slate-950 tabular-nums">{hidden ? "****" : money(amount)}</dd>
            </div>
          ) : null)}
        </dl>
        <Link href="/my-balance" prefetch={false} onClick={() => setOpen(false)}
          className="flex min-h-11 items-center justify-between border-t px-4 py-3 text-sm font-semibold text-blue-700 hover:bg-blue-50">
          {copy.activity}<ArrowRight aria-hidden="true" className="size-4" />
        </Link>
      </PopoverContent>
    </Popover>
  );
}
