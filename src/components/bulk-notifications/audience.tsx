"use client";

import { useEffect, useState } from "react";
import { Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { audienceRoles, searchAudience, type Audience, type AudienceRole, type AudienceSelection, type RecipientOption } from "@/app/api/bulk-notifications.api";

const roleNames = { CLIENT: ["Clients", "Clientes"], DEALER: ["Dealers", "Dealers"], SUBDEALER: ["Subdealers", "Subdealers"], DISTRIBUTOR: ["Distributors", "Distribuidores"] };
const modes = { NONE: ["None", "Sin selección"], ALL: ["All", "Todos"], SELECTED: ["Choose users", "Elegir usuarios"] };

function UserSearch({ role, selected, es, onChange }: {
  role: AudienceRole; selected: RecipientOption[]; es: boolean; onChange: (list: RecipientOption[]) => void;
}) {
  const [query, setQuery] = useState("");
  const [after, setAfter] = useState(0);
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<RecipientOption[]>([]);
  const [next, setNext] = useState<number | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const roleName = roleNames[role][Number(es)];
  useEffect(() => {
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const page = await searchAudience(role, query.trim(), after);
        if (!active) return;
        setResult(old => after ? [...old, ...page.users] : page.users);
        setNext(page.nextCursor);
        setStatus("ready");
      } catch { if (active) setStatus("error"); }
    }, 220);
    return () => { active = false; clearTimeout(timer); };
  }, [query, after, role, retry]);
  return <div className="mt-3 space-y-2">
    {selected.length > 0 && <ul className="flex flex-wrap gap-1.5">{selected.map(user => <li key={user.id}>
      <button type="button" onClick={() => onChange(selected.filter(u => u.id !== user.id))}
        aria-label={(es ? "Quitar " : "Remove ") + user.username}
        className="inline-flex max-w-full items-center gap-1 rounded-full bg-red-50 px-2 py-1 text-xs font-medium text-red-800">
        {user.username}<X size={12} />
      </button>
    </li>)}</ul>}
    <div className="relative"><Search size={15} className="pointer-events-none absolute left-3 top-3 text-slate-400" />
      <Input type="search" maxLength={120} value={query} className="pl-8" aria-label={(es ? "Buscar en " : "Search ") + roleName}
        placeholder={es ? "Nombre, usuario o correo" : "Name, username or email"}
        onChange={e => { setQuery(e.target.value); setAfter(0); setResult([]); setNext(null); setStatus("loading"); }} />
    </div>
    <div className="max-h-48 overflow-y-auto rounded-lg border" aria-busy={status === "loading"}>
      {result.map(user => <label key={user.id} className="flex cursor-pointer items-start gap-2 border-b px-3 py-2 text-sm last:border-0">
        <input type="checkbox" className="mt-1" checked={selected.some(u => u.id === user.id)}
          onChange={e => onChange(e.target.checked ? [...selected, user] : selected.filter(u => u.id !== user.id))} />
        <span className="min-w-0 break-words">{user.name}{user.name && " "}<span className="text-slate-500">@{user.username}</span></span>
      </label>)}
      {status === "ready" && result.length === 0 && <p className="p-3 text-sm text-slate-500">{es ? "Sin resultados." : "No matches."}</p>}
      {status === "loading" && <p className="p-3 text-sm text-slate-500">{es ? "Buscando…" : "Searching…"}</p>}
    </div>
    {status === "error" && <Button size="sm" variant="outline" onClick={() => { setStatus("loading"); setRetry(n => n + 1); }}>{es ? "Reintentar búsqueda" : "Retry search"}</Button>}
    {status === "ready" && next !== null && <Button type="button" size="sm" variant="outline" onClick={() => { setAfter(next); setStatus("loading"); }}>{es ? "Más resultados" : "More results"}</Button>}
  </div>;
}

export function AudiencePanel({ audience, known, es, onSelection }: {
  audience: Audience; known: Record<number, RecipientOption>; es: boolean;
  onSelection: (role: AudienceRole, selection: AudienceSelection, users?: RecipientOption[]) => void;
}) {
  return <section className="self-start rounded-2xl border bg-white p-5 shadow-sm">
    <h2 className="text-lg font-semibold">{es ? "Audiencia" : "Audience"}</h2>
    <p className="mt-1 text-sm text-slate-600">{es ? "Cada selección incluye únicamente cuentas del rol indicado." : "Each selection includes only accounts in that role."}</p>
    {audienceRoles.map(role => <fieldset key={role} className="mt-5 border-t pt-3">
      <legend className="pr-3 text-sm font-semibold">{roleNames[role][Number(es)]}</legend>
      <div className="flex flex-wrap gap-1">{(Object.keys(modes) as AudienceSelection["mode"][]).map(mode => {
        const checked = audience[role].mode === mode;
        return <label key={mode} className={"relative cursor-pointer rounded-md border px-2.5 py-2 text-xs font-medium has-[:focus-visible]:ring-2 " +
          (checked ? "border-red-700 bg-red-50 text-red-800" : "border-slate-200 text-slate-600")}>
          <input type="radio" className="sr-only" name={"audience-" + role} value={mode} checked={checked}
            onChange={() => onSelection(role, { mode, userIds: [] })} />{modes[mode][Number(es)]}
        </label>;
      })}</div>
      {audience[role].mode === "SELECTED" && <UserSearch role={role} es={es}
        selected={audience[role].userIds.map(id => known[id] ?? { id, name: "", username: "#" + id })}
        onChange={users => onSelection(role, { mode: "SELECTED", userIds: users.map(u => u.id) }, users)} />}
    </fieldset>)}
  </section>;
}
