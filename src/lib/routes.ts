import {
  Grid2X2,
  LayoutDashboard,
  PenLine,
  Settings,
  Type,
  Wand2,
} from "lucide-react";

export const workspaceRoutes = [
  { href: "/dashboard", label: "Dashboard", shortLabel: "Home", icon: LayoutDashboard, primary: true },
  { href: "/collect", label: "Collect", shortLabel: "Collect", icon: PenLine, primary: true },
  { href: "/library", label: "Glyph Library", shortLabel: "Glyphs", icon: Grid2X2, primary: true },
  { href: "/studio", label: "Studio", shortLabel: "Studio", icon: Wand2, primary: true },
  { href: "/fonts", label: "Font Manager", shortLabel: "Fonts", icon: Type, primary: false },
  { href: "/settings", label: "Settings", shortLabel: "Settings", icon: Settings, primary: false },
] as const;

export type WorkspaceRoute = (typeof workspaceRoutes)[number];
