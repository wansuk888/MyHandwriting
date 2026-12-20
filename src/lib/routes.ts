export const workspaceRoutes = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/collect", label: "Collect" },
  { href: "/library", label: "Glyph Library" },
  { href: "/studio", label: "Studio" },
  { href: "/fonts", label: "Font Manager" },
  { href: "/settings", label: "Settings" },
] as const;

export type WorkspaceRoute = (typeof workspaceRoutes)[number];
