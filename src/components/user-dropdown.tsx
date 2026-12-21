"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BadgeCheck,
  Building2,
  ChevronDown,
  Coins,
  LogIn,
  LogOut,
  User,
  UserCircle,
  Wallet,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";

import { useAuth } from "@/contexts/AuthContext";
import { useMyBalance } from "@/contexts/MyBalanceContext";
import { useLoginDialog } from "@/contexts/LoginDialogContext";
import { logoutUser } from "@/app/api/auth/me/auth.api";
import { getMyEarningsAccess } from "@/app/api/company-profits.api";
import { isDealerRole } from "@/lib/rbac";
import { navigateAfterSessionChange } from "@/lib/auth-session";
import { PortalInstallMenuItem } from "@/components/pwa/portal-install-button";
import type { CompanyLocale } from "@/components/company/company-content";

const accountCopy = {
  en: {
    signIn: "Sign in", account: "Account", accountMenu: "Account menu", loading: "Loading...",
    profile: "Profile", balance: "My Balance", branding: "My Branding", earnings: "My earnings", logOut: "Log out",
    signInPrompt: "Sign in to access your workspace.",
  },
  es: {
    signIn: "Iniciar sesión", account: "Cuenta", accountMenu: "Menú de cuenta", loading: "Cargando…",
    profile: "Perfil", balance: "Mi saldo", branding: "Mi marca", earnings: "Mis ganancias", logOut: "Cerrar sesión",
    signInPrompt: "Inicia sesión para acceder a tu espacio de trabajo.",
  },
};

const spanishRoles = new Map([
  ["admin", "Administrador"], ["operator", "Operador"], ["dealer", "Distribuidor"],
  ["client", "Cliente"], ["technician", "Técnico"],
]);

function MyEarningsMenuItem({ label, onSelect }: { label: string; onSelect: () => void }) {
  const [allowed, setAllowed] = useState(false);
  useEffect(() => {
    let active = true;
    getMyEarningsAccess().then(({ canViewMyEarnings }) => {
      if (active) setAllowed(canViewMyEarnings === true);
    }).catch(() => { /* Keep the link hidden until access is confirmed. */ });
    return () => { active = false; };
  }, []);

  if (!allowed) return null;
  return (
    <DropdownMenuItem asChild className="cursor-pointer gap-2 rounded-lg">
      <Link href="/my-earnings" prefetch={false} onClick={onSelect}>
        <Wallet className="h-4 w-4 text-slate-500" />
        {label}
      </Link>
    </DropdownMenuItem>
  );
}

export function UserDropdown({ locale }: { locale: CompanyLocale }) {
  const { isAuthenticated, user, isLoading } = useAuth();
  const { balance, error: balanceError, refresh: refreshBalance } = useMyBalance();
  const { openLoginDialog } = useLoginDialog();
  const router = useRouter();
  const copy = accountCopy[locale];
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);

  const fullName = `${user?.firstName ?? ""} ${user?.lastName ?? ""}`.trim();
  const displayName = fullName || user?.username || user?.email || copy.account;
  const triggerName = user?.username || user?.firstName || copy.account;

  const initials = useMemo(() => {
    if (!user) return "U";

    const first = user.firstName?.trim()?.[0];
    const last = user.lastName?.trim()?.[0];

    if (first || last) return `${first ?? ""}${last ?? ""}`.toUpperCase();

    return (user.username?.[0] || user.email?.[0] || "U").toUpperCase();
  }, [user]);

  const roleName = user?.role?.name;

  const handleLogout = async () => {
    try {
      window.dispatchEvent(new Event("auth:manual-logout"));

      await logoutUser();

      setIsDropdownOpen(false);
      navigateAfterSessionChange("/");
    } catch (error) {
      console.error("Logout error:", error);
    }
  };

  const handleOpenLogin = () => {
    setIsDropdownOpen(false);
    openLoginDialog("manual");
  };

  if (isLoading) {
    return (
      <Button
        variant="ghost"
        disabled
        className="text-white/70 hover:bg-white/10 hover:text-white"
      >
        <User className="h-4 w-4 animate-spin" />
        <span className="ml-1">{copy.loading}</span>
      </Button>
    );
  }

  return (
    <DropdownMenu open={isDropdownOpen} onOpenChange={open => {
      setIsDropdownOpen(open);
      if (open && balanceError) refreshBalance();
    }}>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          aria-label={isAuthenticated ? `${copy.accountMenu}, ${triggerName}` : copy.signIn}
          className={
            isAuthenticated
              ? "h-11 min-w-11 gap-2 rounded-full px-1 text-white/85 hover:bg-white/10 hover:text-white sm:h-10 sm:px-2 sm:pr-3 data-[state=open]:bg-white/10 data-[state=open]:text-white"
              : "h-10 gap-2 rounded-full px-3 text-white/85 hover:bg-white/10 hover:text-white data-[state=open]:bg-white/10 data-[state=open]:text-white"
          }
        >
          {isAuthenticated && user ? (
            <>
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-red-600 text-xs font-bold text-white shadow-sm ring-1 ring-white/15">
                {initials}
              </span>

              <span className="hidden max-w-28 truncate text-sm font-semibold sm:inline">
                {triggerName}
              </span>

              <ChevronDown className="hidden h-4 w-4 text-white/60 sm:block" />
            </>
          ) : (
            <>
              <User className="h-4 w-4" />
              <span className="hidden text-sm font-semibold sm:inline">
                {copy.signIn}
              </span>
            </>
          )}
        </Button>
      </DropdownMenuTrigger>

      <DropdownMenuContent
        lang={locale}
        className="w-72 rounded-2xl border-slate-200 p-2 shadow-xl"
        align="end"
        forceMount
      >
        {isAuthenticated && user ? (
          <>
            <DropdownMenuLabel className="p-3 font-normal">
              <div className="flex items-start gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-red-600 to-red-800 text-sm font-bold text-white shadow-sm">
                  {initials}
                </div>

                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-slate-950">
                    {displayName}
                  </p>

                  {user.email && (
                    <p className="mt-1 truncate text-xs text-muted-foreground">
                      {user.email}
                    </p>
                  )}

                  {roleName && (
                    <div className="mt-2 inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-1 text-xs font-semibold capitalize text-slate-700">
                      <BadgeCheck className="h-3 w-3 text-red-600" />
                      {locale === "es" ? spanishRoles.get(roleName) ?? roleName : roleName}
                    </div>
                  )}
                </div>
              </div>
            </DropdownMenuLabel>

            <DropdownMenuSeparator />

            <DropdownMenuItem
              className="cursor-pointer gap-2 rounded-lg"
              onClick={() => {
                setIsDropdownOpen(false);
                router.push("/profile");
              }}
            >
              <UserCircle className="h-4 w-4 text-slate-500" />
              {copy.profile}
            </DropdownMenuItem>

            {balance?.visible && (
              <DropdownMenuItem asChild className="cursor-pointer gap-2 rounded-lg">
                <Link href="/my-balance" prefetch={false} onClick={() => setIsDropdownOpen(false)}>
                  <Coins className="h-4 w-4 text-slate-500" />
                  {copy.balance}
                </Link>
              </DropdownMenuItem>
            )}

            {isDropdownOpen && (
              <MyEarningsMenuItem key={user.id} label={copy.earnings} onSelect={() => setIsDropdownOpen(false)} />
            )}

            <PortalInstallMenuItem locale={locale} onSelected={() => setIsDropdownOpen(false)} />

            {isDealerRole(roleName) && (
              <DropdownMenuItem
                className="cursor-pointer gap-2 rounded-lg"
                onClick={() => {
                  setIsDropdownOpen(false);
                  router.push("/profile/branding");
                }}
              >
                <Building2 className="h-4 w-4 text-slate-500" />
                {copy.branding}
              </DropdownMenuItem>
            )}

            <DropdownMenuSeparator />

            <DropdownMenuItem
              className="cursor-pointer gap-2 rounded-lg text-red-600 focus:bg-red-50 focus:text-red-700"
              onClick={handleLogout}
            >
              <LogOut className="h-4 w-4" />
              {copy.logOut}
            </DropdownMenuItem>
          </>
        ) : (
          <>
            <DropdownMenuLabel className="p-3">
              <div className="space-y-1">
                <p className="text-sm font-semibold text-slate-950">{copy.account}</p>
                <p className="text-xs font-normal text-muted-foreground">
                  {copy.signInPrompt}
                </p>
              </div>
            </DropdownMenuLabel>

            <DropdownMenuSeparator />

            <DropdownMenuItem
              className="cursor-pointer gap-2 rounded-lg"
              onSelect={(e) => {
                e.preventDefault();
                handleOpenLogin();
              }}
            >
              <LogIn className="h-4 w-4 text-slate-500" />
              {copy.signIn}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
