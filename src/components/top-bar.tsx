"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { usePortalLanguage } from "@/contexts/PortalLanguageContext";
import { PortalLanguageSwitch } from "@/components/portal-language-switch";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { UserDropdown } from "@/components/user-dropdown";
import { MyBalanceIndicator } from "@/components/my-balance-indicator";
import { SettingsMenuItems } from "./settings-menu-items";
import { Menu, FileText, ShoppingBag, ShoppingCart, Settings, Hammer, Warehouse, Users, Gift, ChevronDown } from "lucide-react";
import Link from "next/link";
import Image from "next/image";
import brandLogo from "../../public/logo.png";
import { NotificationBell } from "./notifications-bell";
import { canAccessSettings, canAccessWarehouse } from "@/lib/rbac";
import { usePathname } from "next/navigation";
import { useCompanyBranding } from "@/contexts/CompanyBrandingContext";

const navigationCopy = {
  en: {
    portal: "Impact Windows Portal", navigation: "Navigation", open: "Open navigation menu", close: "Close menu",
    estimates: "Estimates", installations: "Installations", orders: "Orders", materials: "Materials",
    myNetwork: "My network", referrals: "Customer referrals",
    dealerDetail: "Invite and manage dealers in your network.",
    referralDetail: "Invite customers and earn rewards on eligible material purchases.",
    myDealers: "My dealers", dealerNetwork: "Dealer network", warehouse: "Warehouse", settings: "Settings",
  },
  es: {
    portal: "Portal de ventanas de impacto", navigation: "Navegación", open: "Abrir menú de navegación", close: "Cerrar menú",
    estimates: "Cotizaciones", installations: "Instalaciones", orders: "Órdenes", materials: "Materiales",
    myNetwork: "Mi red", referrals: "Referidos de clientes",
    dealerDetail: "Invita y administra distribuidores en tu red.",
    referralDetail: "Invita clientes y gana recompensas por sus compras de materiales elegibles.",
    myDealers: "Mis distribuidores", dealerNetwork: "Red de distribuidores", warehouse: "Almacén", settings: "Configuración",
  },
};

function TopBar() {
  const { isAuthenticated, user } = useAuth();
  const { companyName } = useCompanyBranding();
  const { locale, saving, changeLanguage } = usePortalLanguage();
  const copy = navigationCopy[locale];
  const [mounted, setMounted] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const pathname = usePathname();

  const role = user?.role?.name;
  const links = [
    { href: "/estimates", label: copy.estimates, icon: FileText },
    { href: "/installations", label: copy.installations, icon: Hammer },
    { href: "/orders", label: copy.orders, icon: ShoppingBag },
    { href: "/materials", label: copy.materials, icon: ShoppingCart },
  ];
  const networkLinks = [
    ...(["dealer", "admin", "operator"].includes(role ?? "") ? [{
      href: "/dealers", label: role === "dealer" ? copy.myDealers : copy.dealerNetwork,
      icon: Users, detail: copy.dealerDetail,
    }] : []),
    ...(role === "dealer" || role === "client" ? [{
      href: "/referrals", label: copy.referrals, icon: Gift, detail: copy.referralDetail,
    }] : []),
  ];
  const isSettingsActive = pathname.startsWith("/settings");
  const hasStaffNavigation = canAccessWarehouse(role) || canAccessSettings(role);
  const desktopMenuVisibility = hasStaffNavigation ? "hidden 2xl:flex" : "hidden xl:flex";
  const mobileMenuVisibility = hasStaffNavigation ? "2xl:hidden" : "xl:hidden";

  const navButtonClass = (active: boolean) =>
    active
      ? "bg-red-600/15 text-red-300 ring-1 ring-red-500/30 hover:bg-red-600/20 hover:text-red-200"
      : "text-white/75 hover:bg-white/10 hover:text-white";

  const mobileNavButtonClass = (active: boolean) =>
    active
      ? "bg-red-50 text-red-700 hover:bg-red-50 hover:text-red-700"
      : "text-slate-700 hover:bg-slate-100 hover:text-slate-950";

  const isActive = (href: string) => pathname === href || pathname.startsWith(href + "/");
  const closeMobileMenu = () => setMobileMenuOpen(false);
  function renderNavigation(mobile: boolean) {
    const linkClass = (active: boolean) => (mobile ? "w-full justify-start " + mobileNavButtonClass(active) : navButtonClass(active));
    const iconClass = mobile ? "mr-2 h-4 w-4" : "h-4 w-4";
    function renderLink({ href, label, icon: Icon }: (typeof links)[number]) {
      const active = isActive(href);
      return (
        <Button key={href} variant="ghost" className={linkClass(active)} asChild>
          <Link href={href} aria-current={active ? "page" : undefined} onClick={mobile ? closeMobileMenu : undefined}>
            <Icon aria-hidden="true" className={iconClass} />{label}
          </Link>
        </Button>
      );
    }
    return <>
      {links.map(renderLink)}
      {networkLinks.length === 1 && renderLink(networkLinks[0])}
      {networkLinks.length === 2 && (mobile ? (
        <details className="group">
          <summary className={"flex cursor-pointer list-none items-center gap-2 rounded-md px-4 py-2 text-sm font-medium [&::-webkit-details-marker]:hidden " + mobileNavButtonClass(networkLinks.some(({ href }) => isActive(href)))}>
            <Users aria-hidden="true" className={iconClass} />{copy.myNetwork}
            <ChevronDown aria-hidden="true" className="ml-auto h-3 w-3 group-open:rotate-180" />
          </summary>
          <div className="ml-4 mt-1 space-y-1 border-l pl-2">
            {networkLinks.map(({ href, label, icon: Icon, detail }) => (
              <Link key={href} href={href} aria-label={label} aria-describedby={"mobile-network-detail-" + href.slice(1)}
                aria-current={isActive(href) ? "page" : undefined} onClick={closeMobileMenu}
                className={"flex items-start gap-2 rounded-md px-3 py-2 text-sm " + mobileNavButtonClass(isActive(href))}>
                <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                <span className="flex flex-col gap-0.5">
                  <span className="font-medium">{label}</span>
                  <span id={"mobile-network-detail-" + href.slice(1)} className="text-xs text-muted-foreground">{detail}</span>
                </span>
              </Link>
            ))}
          </div>
        </details>
      ) : (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" className={linkClass(networkLinks.some(({ href }) => isActive(href)))}>
              <Users aria-hidden="true" className={iconClass} />{copy.myNetwork}
              <ChevronDown aria-hidden="true" className="h-3 w-3" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent lang={locale} align="center" className="w-64">
            {networkLinks.map(({ href, label, icon: Icon, detail }) => (
              <DropdownMenuItem key={href} asChild className="items-start px-3 py-2">
                <Link href={href} aria-label={label} aria-describedby={"network-detail-" + href.slice(1)}
                  aria-current={isActive(href) ? "page" : undefined}>
                  <Icon aria-hidden="true" className="mt-0.5 size-4" />
                  <span className="flex flex-col gap-0.5">
                    <span className="font-medium">{label}</span>
                    <span id={"network-detail-" + href.slice(1)} className="text-xs text-muted-foreground">{detail}</span>
                  </span>
                </Link>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      ))}
      {canAccessWarehouse(role) && renderLink({ href: "/warehouse", label: copy.warehouse, icon: Warehouse })}
    </>;
  }

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  const brand = (
    // eslint-disable-next-line @next/next/no-html-link-for-pages -- Reload the entire dashboard on every logo click, including from home.
    <a
      href="/"
      className="group flex min-w-0 items-center gap-1.5 rounded-2xl py-1 transition hover:bg-white/10 sm:gap-3 sm:px-2"
    >
      <Image
        src={brandLogo}
        alt=""
        width={52}
        height={52}
        className="h-11 w-auto shrink-0 -translate-y-0.5 object-contain transition group-hover:scale-[1.02] sm:h-14"
        style={{
          filter:
            "drop-shadow(0 0 1px rgba(226, 232, 240, 0.8)) drop-shadow(0 0 3px rgba(226, 232, 240, 0.3)) drop-shadow(0 5px 3px rgba(0, 0, 0, 0.8))",
        }}
        priority
      />

      <div className="min-w-0 leading-tight max-[405px]:group-has-[[data-my-balance]]/header:sr-only">
        <h1 className="line-clamp-2 text-sm font-bold tracking-tight text-white sm:truncate sm:text-xl">
          {companyName}
        </h1>
        <p className="hidden truncate text-xs font-medium text-white/50 xl:block">
          {copy.portal}
        </p>
      </div>
    </a>
  );

  if (!mounted) {
    return (
      <header data-app-header lang={locale} className="sticky top-0 z-50 bg-slate-950/95 shadow-[0_12px_35px_rgba(2,6,23,0.28)] backdrop-blur-xl">
        <div className="flex h-20 items-center justify-between px-4 sm:px-6 lg:px-8">
          {brand}

          <div className="flex items-center gap-4">
            <div className={`h-9 w-28 animate-pulse rounded-xl bg-slate-200 ${desktopMenuVisibility}`} />
            <div className="h-9 w-9 animate-pulse rounded-full bg-slate-200" />
            <div className={`h-9 w-9 animate-pulse rounded-xl bg-slate-200 ${mobileMenuVisibility}`} />
          </div>
        </div>

        <div className="h-px w-full bg-gradient-to-r from-transparent via-red-500 to-transparent" />
      </header>
    );
  }

  return (
    <header data-app-header lang={locale} className="sticky top-0 z-50 bg-slate-950/95 shadow-[0_12px_35px_rgba(2,6,23,0.28)] backdrop-blur-xl">
      <div className="group/header flex h-20 items-center justify-between gap-1 px-2 sm:gap-2 sm:px-6 lg:px-8">
        {brand}

        {isAuthenticated && (
          <nav aria-label={copy.navigation} className={`shrink-0 items-center gap-1 ${desktopMenuVisibility}`}>
            {renderNavigation(false)}

            {canAccessSettings(role) && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    className={navButtonClass(isSettingsActive)}
                  >
                    <Settings className="h-4 w-4" />
                    {copy.settings}
                  </Button>
                </DropdownMenuTrigger>

                <DropdownMenuContent lang={locale} className="w-64" align="center">
                  <SettingsMenuItems role={role} locale={locale} />
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </nav>
        )}

        <div className="flex shrink-0 items-center gap-0.5 sm:gap-2">
          <div className={mobileMenuVisibility}>
            {isAuthenticated && (
              <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
                <SheetTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="rounded-xl text-white/75 hover:bg-white/10 hover:text-white"
                    aria-label={copy.open}
                  >
                    <Menu className="h-5 w-5" />
                  </Button>
                </SheetTrigger>

                <SheetContent side="left" lang={locale} closeLabel={copy.close} aria-describedby={undefined}>
                  <SheetHeader>
                    <SheetTitle>{copy.navigation}</SheetTitle>
                  </SheetHeader>

                  <nav aria-label={copy.navigation} className="mt-6 flex flex-col gap-3 overflow-y-auto">
                    {renderNavigation(true)}

                    {canAccessSettings(role) && (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="ghost"
                            className={`w-full justify-start ${mobileNavButtonClass(isSettingsActive)}`}
                          >
                            <Settings className="mr-2 h-4 w-4" />
                            {copy.settings}
                          </Button>
                        </DropdownMenuTrigger>

                        <DropdownMenuContent lang={locale} className="w-56">
                          <SettingsMenuItems role={role} locale={locale} />
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </nav>
                </SheetContent>
              </Sheet>
            )}
          </div>

          {isAuthenticated && (
            <>
              <PortalLanguageSwitch locale={locale} saving={saving} onChange={changeLanguage} />
              <MyBalanceIndicator key={user?.id} locale={locale} />
              <NotificationBell locale={locale} />
            </>
          )}

          <UserDropdown locale={locale} />
        </div>
      </div>

      <div className="h-px w-full bg-gradient-to-r from-transparent via-red-600/80 to-transparent" />
    </header>
  );
}

export default TopBar;
