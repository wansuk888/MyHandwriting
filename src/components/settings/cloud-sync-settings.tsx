"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import type { SyncConflictRecord } from "@/modules/glyphs/glyph-types";
import { localDatabase } from "@/modules/storage/db";
import {
  deleteCloudSyncData,
  disableCloudSync,
  enableCloudSync,
  getSyncQueueSummary,
  resolveSyncConflict,
  syncNow,
} from "@/modules/sync/sync-engine";
import { createCloudSyncClient, isCloudSyncConfigured } from "@/modules/sync/supabase-client";

function formatDate(value: string | null): string {
  if (!value) return "Not synced yet";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Not synced yet" : date.toLocaleString();
}

function friendlyError(error: unknown): string {
  if (!(error instanceof Error)) return "The Cloud Sync operation failed. Please try again.";
  if (error.message === "OFFLINE") return "You are offline. Your local data is safe; Sync will retry when the connection returns.";
  if (error.message === "AUTH_REQUIRED") return "Sign in again to continue Cloud Sync.";
  if (error.message === "ACCOUNT_MISMATCH") return "This device is linked to a different Cloud account. Sign in to the linked account and delete its Cloud data before linking a different account.";
  if (error.message === "PARTIAL_SYNC_FAILURE") return "Some records could not be synced. Your local data is safe; check the Failed count and try Sync now again.";
  if (error.message === "LOCAL_STROKE_PAYLOAD_MISSING") return "A handwriting sample is missing its local stroke data. The Cloud copy was left unchanged; restore the sample data before retrying.";
  if (error.message.includes("Failed to fetch")) return "Could not reach Supabase. Check your connection and project configuration.";
  return error.message;
}

export function CloudSyncSettings() {
  const client = useMemo(() => createCloudSyncClient(), []);
  const [configured, setConfigured] = useState(false);
  const [email, setEmail] = useState("");
  const [signedInEmail, setSignedInEmail] = useState<string | null>(null);
  const [signedInUserId, setSignedInUserId] = useState<string | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [summary, setSummary] = useState({
    pending: 0,
    processing: 0,
    synced: 0,
    failed: 0,
    conflict: 0,
    lastSyncedAt: null as string | null,
  });
  const [conflicts, setConflicts] = useState<SyncConflictRecord[]>([]);

  const refreshLocalStatus = useCallback(async () => {
    const [nextSummary, syncSetting, nextConflicts] = await Promise.all([
      getSyncQueueSummary(),
      localDatabase.syncMetadata.get("sync.enabled"),
      localDatabase.syncConflicts.orderBy("createdAt").reverse().toArray(),
    ]);
    setSummary(nextSummary);
    setEnabled(syncSetting?.value === true);
    setConflicts(nextConflicts);
  }, []);

  useEffect(() => {
    setConfigured(isCloudSyncConfigured());
    void refreshLocalStatus();
    if (!client) return;

    let active = true;
    void client.auth.getUser().then(({ data, error: authError }) => {
      if (!active || authError) return;
      setSignedInEmail(data.user?.email ?? null);
      setSignedInUserId(data.user?.id ?? null);
    });

    const handleSyncStatus = () => void refreshLocalStatus();
    window.addEventListener("myhandwriting:sync-status", handleSyncStatus);

    const { data: authListener } = client.auth.onAuthStateChange((_event, session) => {
      setSignedInEmail(session?.user.email ?? null);
      setSignedInUserId(session?.user.id ?? null);
      setError("");
      void refreshLocalStatus();
    });

    return () => {
      active = false;
      window.removeEventListener("myhandwriting:sync-status", handleSyncStatus);
      authListener.subscription.unsubscribe();
    };
  }, [client, refreshLocalStatus]);

  const runAction = async (action: () => Promise<void>, successMessage: string) => {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await action();
      setMessage(successMessage);
      await refreshLocalStatus();
    } catch (caught) {
      setError(friendlyError(caught));
      await refreshLocalStatus();
    } finally {
      setBusy(false);
    }
  };

  const handleSendLink = async () => {
    if (!client || !email.trim()) return;
    await runAction(async () => {
      const { error: authError } = await client.auth.signInWithOtp({
        email: email.trim(),
        options: {
          emailRedirectTo: `${window.location.origin}/settings`,
        },
      });
      if (authError) throw authError;
    }, "A sign-in link has been sent. Open it on this device to connect your account.");
  };

  const handleEnable = async () => {
    if (!client || !consent) return;
    await runAction(() => enableCloudSync(client), "Cloud Sync is enabled on this device.");
  };

  const handleSync = async () => {
    if (!client) return;
    await runAction(() => syncNow(client), "Sync check completed.");
  };

  const handleDisable = async () => {
    await runAction(() => disableCloudSync(), "Sync is paused on this device. Cloud data has not been deleted.");
  };

  const handleDisconnect = async () => {
    if (!client) return;
    const confirmed = window.confirm(
      "Disconnect this account on this device? Sync will be disabled here. Existing Cloud data and local data will remain.",
    );
    if (!confirmed) return;
    await runAction(async () => {
      await disableCloudSync();
      const { error: authError } = await client.auth.signOut();
      if (authError) throw authError;
      setSignedInEmail(null);
      setSignedInUserId(null);
    }, "The account has been disconnected. Local and Cloud data were kept.");
  };

  const handleDeleteCloudData = async () => {
    if (!client) return;
    const confirmed = window.confirm(
      "Permanently delete this account's MyHandwriting Cloud Sync project and uploaded stroke files? This does not delete local IndexedDB data. This action cannot be undone.",
    );
    if (!confirmed) return;
    await runAction(() => deleteCloudSyncData(client), "Cloud data was deleted. Local data on this device remains.");
  };

  const handleResolveConflict = async (conflict: SyncConflictRecord, choice: "local" | "cloud") => {
    if (!client) return;
    const description = choice === "local"
      ? "Keep the version on this device and replace the Cloud version?"
      : "Replace this device's version with the Cloud version?";
    if (!window.confirm(description)) return;

    await runAction(async () => {
      await resolveSyncConflict(client, conflict.id, choice);
      if (choice === "local" && enabled) await syncNow(client);
    }, choice === "local"
      ? (enabled ? "The local version was queued for sync." : "The local version is kept on this device and will sync when you enable Sync again.")
      : "The Cloud version was restored on this device.");
  };

  return (
    <section aria-labelledby="cloud-sync-title" className="settings-section">
      <div className="settings-section-heading">
        <span className="settings-section-icon"><span aria-hidden="true">↗</span></span>
        <div>
          <h2 id="cloud-sync-title">Cloud backup and sync</h2>
          <p>Optional account-based backup. Local storage continues to work without it.</p>
        </div>
      </div>

      <Card className="settings-card cloud-sync-card">
        {!configured && (
          <div className="cloud-sync-notice" role="status">
            <strong>Cloud connection is not configured</strong>
            <p>
              This app deployment has no Supabase project credentials yet. Add
              NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY after the
              dedicated MyHandwriting Supabase project and migration are ready.
            </p>
            {enabled && (
              <Button disabled={busy} onClick={handleDisable} type="button" variant="secondary">
                Pause Sync on this device
              </Button>
            )}
          </div>
        )}

        {configured && !signedInUserId && (
          <div className="cloud-sync-stack">
            <div>
              <strong>Connect with email</strong>
              <p>We will email a one-time sign-in link. No password is stored by this app.</p>
            </div>
            <div className="cloud-sync-signin">
              <Input
                autoComplete="email"
                label="Email address"
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@example.com"
                required
                type="email"
                value={email}
              />
              <Button disabled={busy || !email.trim()} onClick={handleSendLink} type="button">
                Send sign-in link
              </Button>
            </div>
          </div>
        )}

        {configured && signedInUserId && (
          <div className="cloud-sync-stack">
            <div className="cloud-sync-account">
              <div>
                <strong>Connected account</strong>
                <p>{signedInEmail ?? signedInUserId}</p>
              </div>
              <Badge tone={enabled ? "success" : "neutral"}>{enabled ? "Sync enabled" : "Sync disabled"}</Badge>
            </div>

            {!enabled && (
              <div className="cloud-sync-consent">
                <strong>What will be uploaded when you enable Sync</strong>
                <p>
                  glyph catalog metadata; handwriting sample and composition text, metadata,
                  and linked raw stroke data; collection session details and notes; saved Studio
                  source text, settings, seeds, and render manifests; and font project metadata.
                  These files are stored in a private bucket under your account.
                </p>
                <p>
                  Nothing is uploaded just because you sign in. Uploads begin only after you
                  enable Sync below. App appearance settings and exported files are not included.
                </p>
                <label className="cloud-sync-checkbox">
                  <input checked={consent} onChange={(event) => setConsent(event.target.checked)} type="checkbox" />
                  <span>I understand and agree to upload the listed MyHandwriting data to my private Cloud Sync account.</span>
                </label>
                <Button disabled={busy || !consent} onClick={handleEnable} type="button">
                  Enable Cloud Sync
                </Button>
              </div>
            )}

            {enabled && (
              <>
                <div className="cloud-sync-status-grid">
                  <div><span>Pending</span><strong>{summary.pending + summary.processing}</strong></div>
                  <div><span>Synced operations</span><strong>{summary.synced}</strong></div>
                  <div><span>Failed</span><strong>{summary.failed}</strong></div>
                  <div><span>Conflicts</span><strong>{summary.conflict}</strong></div>
                </div>
                <p className="cloud-sync-last-sync">Last synced: {formatDate(summary.lastSyncedAt)}</p>
                <div className="cloud-sync-actions">
                  <Button disabled={busy} onClick={handleSync} type="button">Sync now</Button>
                  <Button disabled={busy} onClick={handleDisable} type="button" variant="secondary">Disable Sync</Button>
                  <Button disabled={busy} onClick={handleDisconnect} type="button" variant="secondary">Disconnect</Button>
                </div>
              </>
            )}

            <div className="cloud-sync-danger-zone">
              <strong>Delete Cloud data</strong>
              <p>Deletes this account's Cloud Sync project and uploaded files. Local IndexedDB data is not touched.</p>
              <Button disabled={busy} onClick={handleDeleteCloudData} type="button" variant="danger">
                Delete Cloud data
              </Button>
            </div>
          </div>
        )}

        {message && <p className="cloud-sync-success" role="status">{message}</p>}
        {error && <p className="cloud-sync-error" role="alert">{error}</p>}
        {conflicts.length > 0 && (
          <div className="cloud-sync-conflicts">
            <div>
              <strong>Resolve version conflicts</strong>
              <p>Both versions are kept until you choose which one should become current.</p>
            </div>
            {conflicts.map((conflict) => (
              <div className="cloud-sync-conflict" key={conflict.id}>
                <div>
                  <strong>{conflict.entityType}</strong>
                  <span>Record {conflict.entityId}</span>
                  <span>Cloud revision {conflict.remoteRevision}</span>
                </div>
                <div className="cloud-sync-actions">
                  <Button disabled={busy} onClick={() => void handleResolveConflict(conflict, "local")} type="button" size="sm">
                    Keep this device
                  </Button>
                  <Button disabled={busy} onClick={() => void handleResolveConflict(conflict, "cloud")} type="button" size="sm" variant="secondary">
                    Use Cloud version
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </section>
  );
}
