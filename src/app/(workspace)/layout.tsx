import Link from "next/link";
import type { ReactNode } from "react";
import { workspaceRoutes } from "@/lib/routes";

export default function WorkspaceLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <div className="min-h-screen">
      <header className="border-b border-[var(--border)] bg-[var(--surface)]">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-4 sm:px-6">
          <Link className="w-fit text-lg font-semibold tracking-tight" href="/dashboard">
            MyHandwriting
          </Link>
          <nav aria-label="Primary navigation" className="flex gap-2 overflow-x-auto pb-1 text-sm">
            {workspaceRoutes.map((route) => (
              <Link
                className="shrink-0 rounded-md px-3 py-2 text-[var(--muted)] transition-colors hover:bg-black/5 hover:text-[var(--foreground)]"
                href={route.href}
                key={route.href}
              >
                {route.label}
              </Link>
            ))}
          </nav>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-10">{children}</main>
    </div>
  );
}
