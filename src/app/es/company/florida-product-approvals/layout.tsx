import type { ReactNode } from "react";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Own the public, localized not-found boundary for this branch.
export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
