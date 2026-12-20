"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { useTheme } from "@/components/app-shell/theme-provider";

type ThemeControlProps = Readonly<{ compact?: boolean }>;

export function ThemeControl({ compact = false }: ThemeControlProps) {
  const { theme, setTheme } = useTheme();

  return (
    <label className={compact ? "theme-control theme-control-compact" : "theme-control"}>
      <span className="sr-only">Appearance</span>
      {!compact && <span className="theme-control-label">Appearance</span>}
      <span className="theme-select-wrap">
        {theme === "light" && <Sun aria-hidden="true" size={15} />}
        {theme === "dark" && <Moon aria-hidden="true" size={15} />}
        {theme === "system" && <Monitor aria-hidden="true" size={15} />}
        <select
          aria-label="Appearance"
          className="theme-select"
          onChange={(event) => setTheme(event.target.value as "light" | "dark" | "system")}
          value={theme}
        >
          <option value="system">System</option>
          <option value="light">Light</option>
          <option value="dark">Dark</option>
        </select>
      </span>
    </label>
  );
}
