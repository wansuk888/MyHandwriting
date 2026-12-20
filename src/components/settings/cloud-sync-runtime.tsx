"use client";

import { useEffect } from "react";
import { isSyncEnabled } from "@/modules/storage/sync-outbox-repository";
import { syncNow } from "@/modules/sync/sync-engine";
import { createCloudSyncClient } from "@/modules/sync/supabase-client";

export function CloudSyncRuntime() {
  useEffect(() => {
    const client = createCloudSyncClient();
    if (!client) return;

    let running = false;
    const trySync = async () => {
      if (running || !navigator.onLine || !(await isSyncEnabled())) return;
      running = true;
      try {
        await syncNow(client);
      } catch {
        // Queue entries retain their retry state; Settings reads their durable status.
      } finally {
        running = false;
        window.dispatchEvent(new Event("myhandwriting:sync-status"));
      }
    };

    const handleOnline = () => void trySync();
    const handleVisible = () => {
      if (document.visibilityState === "visible") void trySync();
    };
    const { data: authListener } = client.auth.onAuthStateChange((_event, session) => {
      if (session) void trySync();
    });

    window.addEventListener("online", handleOnline);
    document.addEventListener("visibilitychange", handleVisible);
    void trySync();

    return () => {
      window.removeEventListener("online", handleOnline);
      document.removeEventListener("visibilitychange", handleVisible);
      authListener.subscription.unsubscribe();
    };
  }, []);

  return null;
}
