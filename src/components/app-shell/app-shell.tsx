"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { HardDrive, MoreHorizontal } from "lucide-react";
import { workspaceRoutes } from "@/lib/routes";
import { ThemeControl } from "@/components/app-shell/theme-control";

type AppShellProps = Readonly<{ children: ReactNode }>;

export function AppShell({ children }: AppShellProps) {
  const pathname = usePathname();
  const [moreOpen, setMoreOpen] = useState(false);
  const primaryRoutes = workspaceRoutes.filter((route) => route.primary);
  const secondaryRoutes = workspaceRoutes.filter((route) => !route.primary);
  const currentRoute = workspaceRoutes.find(
    (route) => pathname === route.href || pathname.startsWith(`${route.href}/`),
  );
  const secondaryActive = secondaryRoutes.some((route) => pathname.startsWith(route.href));

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">Skip to content</a>

      <aside aria-label="Workspace sidebar" className="sidebar">
        <Link aria-label="MyHandwriting home" className="brand" href="/dashboard">
          <span aria-hidden="true" className="brand-mark">M</span>
          <span className="brand-copy">
            <span className="brand-name">MyHandwriting</span>
            <span className="brand-caption">PERSONAL WORKSPACE</span>
          </span>
        </Link>

        <div className="sidebar-section">
          <p className="sidebar-kicker">Workspace</p>
          <nav aria-label="Main navigation" className="sidebar-nav">
            {workspaceRoutes.map((route) => {
              const Icon = route.icon;
              const active = pathname === route.href || pathname.startsWith(`${route.href}/`);
              return (
                <Link
                  aria-current={active ? "page" : undefined}
                  aria-label={route.label}
                  className={active ? "nav-link nav-link-active" : "nav-link"}
                  href={route.href}
                  key={route.href}
                  title={route.label}
                >
                  <Icon aria-hidden="true" className="nav-icon" size={19} strokeWidth={1.8} />
                  <span className="nav-label">{route.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="sidebar-footer">
          <span className="sidebar-footer-icon"><HardDrive aria-hidden="true" size={16} /></span>
          <span className="sidebar-footer-copy">
            <strong>Local-first workspace</strong>
            <span>Cloud Sync is optional</span>
          </span>
        </div>
      </aside>

      <div className="workspace-column">
        <header className="topbar">
          <div className="topbar-heading">
            <span className="topbar-kicker">MyHandwriting</span>
            <span aria-hidden="true" className="topbar-divider">/</span>
            <span className="topbar-title">{currentRoute?.label ?? "Workspace"}</span>
          </div>
          <div className="topbar-actions">
            <span className="local-status">
              <HardDrive aria-hidden="true" size={15} />
              <span>Local-first</span>
            </span>
            <ThemeControl compact />
          </div>
        </header>

        <main className="workspace-main" id="main-content" tabIndex={-1}>
          {children}
        </main>
      </div>

      <nav aria-label="Mobile navigation" className="mobile-nav">
        {primaryRoutes.map((route) => {
          const Icon = route.icon;
          const active = pathname === route.href || pathname.startsWith(`${route.href}/`);
          return (
            <Link
              aria-current={active ? "page" : undefined}
              className={active ? "mobile-nav-link mobile-nav-link-active" : "mobile-nav-link"}
              href={route.href}
              key={route.href}
              onClick={() => setMoreOpen(false)}
            >
              <Icon aria-hidden="true" size={19} strokeWidth={1.8} />
              <span>{route.shortLabel}</span>
            </Link>
          );
        })}
        <button
          aria-controls="mobile-more-menu"
          aria-expanded={moreOpen}
          aria-label="More navigation options"
          className={moreOpen || secondaryActive ? "mobile-nav-link mobile-nav-link-active" : "mobile-nav-link"}
          onClick={() => setMoreOpen((open) => !open)}
          type="button"
        >
          <MoreHorizontal aria-hidden="true" size={20} />
          <span>More</span>
        </button>
      </nav>

      {moreOpen && (
        <>
          <button
            aria-label="Close more navigation"
            className="more-menu-backdrop"
            onClick={() => setMoreOpen(false)}
            type="button"
          />
          <div className="more-menu" id="mobile-more-menu">
            <p className="more-menu-title">More</p>
            {secondaryRoutes.map((route) => {
              const Icon = route.icon;
              const active = pathname.startsWith(route.href);
              return (
                <Link
                  aria-current={active ? "page" : undefined}
                  className={active ? "more-menu-link more-menu-link-active" : "more-menu-link"}
                  href={route.href}
                  key={route.href}
                  onClick={() => setMoreOpen(false)}
                >
                  <Icon aria-hidden="true" size={18} />
                  <span>{route.label}</span>
                </Link>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
