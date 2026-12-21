/* Run with node scripts/test-network-navigation.cjs. No network or account data. */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const root = path.resolve(__dirname, "../src");
const ui = new Proxy({}, { get: (_, name) => name });

function load(relative, overrides) {
  const filename = path.join(root, relative);
  const source = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    fileName: filename,
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText;
  const module = { exports: {} };
  new Function("require", "module", "exports", source)(id => {
    if (Object.hasOwn(overrides, id)) return overrides[id];
    if (id.startsWith("@/components/ui/") || id === "lucide-react") return ui;
    if (id === "next/link") return "a";
    if (id === "next/image") return "img";
    if (id.endsWith(".png")) return "logo.png";
    return require(id);
  }, module, module.exports);
  return module.exports;
}
const nodes = (tree, match) => !tree || typeof tree !== "object" ? [] : Array.isArray(tree)
  ? tree.flatMap(child => nodes(child, match))
  : [...(match(tree) ? [tree] : []), ...nodes(tree.props?.children, match)];
const text = tree => Array.isArray(tree) ? tree.map(text).join("") :
  typeof tree === "string" ? tree : tree?.props ? text(tree.props.children) : "";

for (const locale of ["en", "es"]) {
  for (const role of ["dealer", "client", "admin", "operator", "technician", undefined]) {
    const TopBar = load("components/top-bar.tsx", {
      react: { useState: () => [true, () => {}], useEffect() {} },
      "next/navigation": { usePathname: () => "/referrals" },
      "@/contexts/AuthContext": { useAuth: () => ({ isAuthenticated: !!role, user: { role: { name: role } } }) },
      "@/contexts/CompanyBrandingContext": { useCompanyBranding: () => ({ companyName: "Test" }) },
      "@/contexts/PortalLanguageContext": { usePortalLanguage: () => ({ locale }) },
      "@/components/portal-language-switch": { PortalLanguageSwitch: "switch" },
      "@/components/user-dropdown": { UserDropdown: "account" },
      "@/components/my-balance-indicator": { MyBalanceIndicator: "balance" },
      "./notifications-bell": { NotificationBell: "bell" },
      "./settings-menu-items": { SettingsMenuItems: "settings-items" },
      "@/lib/rbac": { canAccessSettings: role => role === "admin", canAccessWarehouse: role => role === "admin" },
    }).default;
    const label = locale === "es" ? "Referidos de clientes" : "Customer referrals";
    const group = locale === "es" ? "Mi red" : "My network";
    const navs = nodes(TopBar(), n => n.type === "nav");
    assert.equal(navs.length, role ? 2 : 0);
    for (const [index, nav] of navs.entries()) {
      const link = href => nodes(nav, n => n.type === "a" && n.props.href === href);
      const referralLinks = link("/referrals");
      const dealerLinks = link("/dealers");
      assert.equal(referralLinks.length, Number(["dealer", "client"].includes(role)));
      assert.equal(dealerLinks.length, Number(["dealer", "admin", "operator"].includes(role)));
      if (referralLinks.length) {
        assert.equal(referralLinks[0].props["aria-current"], "page");
        assert.equal(referralLinks[0].props["aria-label"] ?? text(referralLinks[0]), label);
      }
      if (role === "dealer") {
        const trigger = nodes(nav, n => n.type === (index ? "summary" : "Button") && text(n) === group);
        assert.equal(trigger.length, 1);
        for (const option of [referralLinks[0], dealerLinks[0]]) {
          const descriptionId = option.props["aria-describedby"];
          assert.equal(nodes(nav, n => n.props?.id === descriptionId && text(n).length > 30).length, 1);
        }
      } else {
        assert(!text(nav).includes(group));
      }
      if (role === "admin") assert.equal(nodes(nav, n => n.type === "settings-items").length, 1);
    }
  }
}
console.log("Network navigation: 6 profiles, both languages, desktop and mobile passed.");

