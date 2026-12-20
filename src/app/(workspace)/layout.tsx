import type { ReactNode } from "react";
import { AppShell } from "@/components/app-shell/app-shell";
import { CloudSyncRuntime } from "@/components/settings/cloud-sync-runtime";

export default function WorkspaceLayout({ children }: Readonly<{ children: ReactNode }>) {
  return <><CloudSyncRuntime /><AppShell>{children}</AppShell></>;
}
