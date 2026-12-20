"use client";

import { useCallback, useEffect, useState, type ChangeEvent } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useTheme } from "@/components/app-shell/theme-provider";
import {
  clearAllLocalData,
  createBackupBlob,
  getLocalDataSummary,
  importBackupFile,
  inspectBackupFile,
  type BackupInspection,
  type ImportPolicy,
} from "@/modules/backup/backup-service";
import { localDatabase } from "@/modules/storage/db";

type DataSummary = Awaited<ReturnType<typeof getLocalDataSummary>>;
type StorageInfo = { usage: number | null; quota: number | null };

const EMPTY_SUMMARY: DataSummary = {
  glyphCatalog: 0,
  glyphSamples: 0,
  strokePayloads: 0,
  compositionSamples: 0,
  collectionSessions: 0,
  renderProjects: 0,
  fontProjects: 0,
};

function formatBytes(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "Unavailable";
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  if (value < 1024 * 1024 * 1024) return `${(value / (1024 * 1024)).toFixed(1)} MB`;
  return `${(value / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function totalRecords(summary: DataSummary): number {
  return Object.values(summary).reduce((sum, count) => sum + count, 0);
}

export function BackupSettings() {
  const { theme, setTheme } = useTheme();
  const [summary, setSummary] = useState<DataSummary>(EMPTY_SUMMARY);
  const [storage, setStorage] = useState<StorageInfo>({ usage: null, quota: null });
  const [file, setFile] = useState<File | null>(null);
  const [inspection, setInspection] = useState<BackupInspection | null>(null);
  const [policy, setPolicy] = useState<ImportPolicy>("skip-existing");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const refreshLocalInfo = useCallback(async () => {
    try {
      const counts = await getLocalDataSummary(localDatabase);
      setSummary(counts);
    } catch {
      setError("Could not read local database information.");
    }
    try {
      if (navigator.storage?.estimate) {
        const estimate = await navigator.storage.estimate();
        setStorage({
          usage: typeof estimate.usage === "number" ? estimate.usage : null,
          quota: typeof estimate.quota === "number" ? estimate.quota : null,
        });
      }
    } catch {
      setStorage({ usage: null, quota: null });
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(refreshLocalInfo);
    const handleSyncStatus = () => void refreshLocalInfo();
    window.addEventListener("myhandwriting:sync-status", handleSyncStatus);
    return () => window.removeEventListener("myhandwriting:sync-status", handleSyncStatus);
  }, [refreshLocalInfo]);

  const handleExport = async () => {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const blob = await createBackupBlob(localDatabase, { theme }, "0.1.0");
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      const date = new Date().toISOString().slice(0, 10);
      anchor.href = url;
      anchor.download = `myhandwriting-backup-${date}.zip`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      setMessage(`Backup created successfully (${formatBytes(blob.size)}). Keep this file somewhere safe.`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not create the backup.");
    } finally {
      setBusy(false);
      await refreshLocalInfo();
    }
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const selected = event.target.files?.[0] ?? null;
    setFile(selected);
    setInspection(null);
    setError("");
    setMessage("");
    if (!selected) return;
    setBusy(true);
    try {
      const result = await inspectBackupFile(selected, localDatabase);
      setInspection(result);
      setMessage("Backup inspected. Review the counts and conflicts before importing.");
    } catch (caught) {
      setFile(null);
      setError(caught instanceof Error ? caught.message : "This backup could not be inspected.");
    } finally {
      setBusy(false);
      event.target.value = "";
    }
  };

  const handleImport = async () => {
    if (!file || !inspection) return;
    const descriptions: Record<ImportPolicy, string> = {
      "skip-existing": "New records will be added. Existing records with matching IDs will be kept.",
      "duplicate-as-new": "New sample and project IDs will be generated. Matching glyph catalog characters will be reused because each Unicode code point is unique.",
      replace: "Matching records will be replaced with the backup versions. This can overwrite local edits.",
    };
    if (!window.confirm(`Import ${file.name}?\n\n${descriptions[policy]}\n\nA transaction will roll back all changes if an import write fails.`)) return;

    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await importBackupFile(file, policy, localDatabase);
      setTheme(result.preferences.theme);
      setMessage(
        `Import complete. Added ${result.added}, replaced ${result.replaced}, skipped ${result.skipped} records.`,
      );
      setFile(null);
      setInspection(null);
      window.dispatchEvent(new Event("myhandwriting:sync-status"));
      await refreshLocalInfo();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Import failed. Local data was not changed.");
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteLocal = async () => {
    const confirmed = window.confirm(
      "Permanently delete all MyHandwriting data stored in this browser, including samples, strokes, projects, and local Sync queue metadata? Cloud data is not deleted. This device's Sync will be paused. This action cannot be undone.",
    );
    if (!confirmed) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await clearAllLocalData(localDatabase);
      setFile(null);
      setInspection(null);
      setMessage("Local data was deleted. Cloud data was not changed; Sync is now paused on this device.");
      window.dispatchEvent(new Event("myhandwriting:sync-status"));
      await refreshLocalInfo();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Local data could not be deleted.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <section aria-labelledby="backup-title" className="settings-section">
        <div className="settings-section-heading">
          <span className="settings-section-icon" aria-hidden="true">⇄</span>
          <div>
            <h2 id="backup-title">Backup and restore</h2>
            <p>Export a private copy of this device&apos;s dataset or restore it from a backup ZIP.</p>
          </div>
        </div>
        <Card className="settings-card backup-card">
          <div className="backup-summary">
            <div>
              <strong>Local dataset</strong>
              <p>{totalRecords(summary).toLocaleString()} records across seven data collections.</p>
            </div>
            <Badge tone="neutral">On this device</Badge>
          </div>
          <div className="backup-count-grid">
            <div><span>Glyph catalog</span><strong>{summary.glyphCatalog}</strong></div>
            <div><span>Handwriting samples</span><strong>{summary.glyphSamples}</strong></div>
            <div><span>Raw stroke payloads</span><strong>{summary.strokePayloads}</strong></div>
            <div><span>Compositions</span><strong>{summary.compositionSamples}</strong></div>
            <div><span>Collection sessions</span><strong>{summary.collectionSessions}</strong></div>
            <div><span>Studio projects</span><strong>{summary.renderProjects}</strong></div>
            <div><span>Font projects</span><strong>{summary.fontProjects}</strong></div>
          </div>
          <div className="backup-storage">
            <div>
              <strong>Browser storage estimate</strong>
              <p>
                {formatBytes(storage.usage)} used
                {storage.quota !== null ? ` of ${formatBytes(storage.quota)} available` : ""}
              </p>
            </div>
            <Button disabled={busy} onClick={() => void refreshLocalInfo()} size="sm" variant="secondary" type="button">
              Refresh
            </Button>
          </div>
          <div className="backup-action-panel">
            <div>
              <strong>Export backup</strong>
              <p>Creates a ZIP with a readable manifest, schema version, and SHA-256 checksums. Cloud tokens and Sync queue state are excluded.</p>
            </div>
            <Button disabled={busy} onClick={() => void handleExport()} type="button">
              {busy ? "Working…" : "Download backup ZIP"}
            </Button>
          </div>
          <div className="backup-action-panel backup-import-panel">
            <div>
              <strong>Import backup</strong>
              <p>Choose a ZIP to inspect its manifest, integrity, record counts, and conflicts before any data is written.</p>
            </div>
            <label className="backup-file-label">
              <span>Select backup ZIP</span>
              <input
                accept=".zip,application/zip"
                aria-label="Select a MyHandwriting backup ZIP"
                disabled={busy}
                onChange={(event) => void handleFileChange(event)}
                type="file"
              />
            </label>
            {inspection && (
              <div className="backup-inspection" aria-live="polite">
                <div className="backup-inspection-heading">
                  <strong>{inspection.fileName}</strong>
                  <Badge tone="success">Validated</Badge>
                </div>
                <p>
                  Exported {new Date(inspection.manifest.exportedAt).toLocaleString()} ·
                  {" "}{formatBytes(inspection.size)} · schema v{inspection.manifest.schemaVersion}
                </p>
                <div className="backup-count-grid">
                  <div><span>Glyphs</span><strong>{inspection.counts.glyphCatalog}</strong></div>
                  <div><span>Samples</span><strong>{inspection.counts.glyphSamples}</strong></div>
                  <div><span>Strokes</span><strong>{inspection.counts.strokePayloads}</strong></div>
                  <div><span>Compositions</span><strong>{inspection.counts.compositionSamples}</strong></div>
                  <div><span>Sessions</span><strong>{inspection.counts.collectionSessions}</strong></div>
                  <div><span>Studio projects</span><strong>{inspection.counts.renderProjects}</strong></div>
                  <div><span>Font projects</span><strong>{inspection.counts.fontProjects}</strong></div>
                </div>
                <div className="backup-conflicts">
                  <span>Existing ID conflicts: <strong>{inspection.conflicts.total}</strong></span>
                  <span>Glyph code point conflicts: <strong>{inspection.conflicts.codePoint}</strong></span>
                </div>
                <label className="backup-policy-label">
                  Import policy
                  <select disabled={busy} onChange={(event) => setPolicy(event.target.value as ImportPolicy)} value={policy}>
                    <option value="skip-existing">Skip existing records</option>
                    <option value="duplicate-as-new">Duplicate as new</option>
                    <option value="replace">Replace matching records</option>
                  </select>
                </label>
                {policy === "replace" && (
                  <p className="backup-warning">
                    Replace overwrites local records with matching IDs. Review your backup first.
                  </p>
                )}
                <Button disabled={busy} onClick={() => void handleImport()} type="button">
                  {busy ? "Importing…" : "Import selected backup"}
                </Button>
              </div>
            )}
          </div>
          {message && <p className="backup-success" role="status">{message}</p>}
          {error && <p className="backup-error" role="alert">{error}</p>}
          <p className="backup-note">
            Backups include local glyph data, raw strokes, compositions, sessions, Studio and Font project metadata, and the theme preference. They do not include Cloud account sessions, Sync queue records, or exported PNG/SVG/PDF files.
          </p>
        </Card>
      </section>

      <section aria-labelledby="language-title" className="settings-section">
        <div className="settings-section-heading">
          <span className="settings-section-icon" aria-hidden="true">文</span>
          <div>
            <h2 id="language-title">Language</h2>
            <p>Interface language availability.</p>
          </div>
        </div>
        <Card className="settings-card">
          <div className="settings-row">
            <div>
              <strong>English</strong>
              <p>The current interface is English. Thai translation is not implemented yet.</p>
            </div>
            <Badge tone="neutral">Current</Badge>
          </div>
        </Card>
      </section>

      <section aria-labelledby="local-delete-title" className="settings-section">
        <div className="settings-section-heading">
          <span className="settings-section-icon" aria-hidden="true">⌫</span>
          <div>
            <h2 id="local-delete-title">Delete local data</h2>
            <p>Remove data from this browser without deleting the Cloud copy.</p>
          </div>
        </div>
        <Card className="settings-card backup-danger-card">
          <div>
            <strong>Delete all local MyHandwriting data</strong>
            <p>This clears local records and Sync queue metadata in this browser. Your Cloud data is not deleted. The device&apos;s Sync is paused after this action.</p>
          </div>
          <Button disabled={busy} onClick={() => void handleDeleteLocal()} type="button" variant="danger">
            Delete local data
          </Button>
        </Card>
      </section>
    </>
  );
}
