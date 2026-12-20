import { Monitor, ShieldCheck } from "lucide-react";
import { ThemeControl } from "@/components/app-shell/theme-control";
import { Card } from "@/components/ui/card";
import { CloudSyncSettings } from "@/components/settings/cloud-sync-settings";
import { BackupSettings } from "@/components/settings/backup-settings";

export default function SettingsPage() {
  return (
    <section className="page-stack">
      <div className="page-heading">
        <div>
          <p className="eyebrow">PREFERENCES</p>
          <h1>Settings</h1>
          <p className="page-description">
            Manage appearance, privacy, and optional Cloud Sync for this device.
          </p>
        </div>
      </div>

      <section aria-labelledby="appearance-title" className="settings-section">
        <div className="settings-section-heading">
          <span className="settings-section-icon"><Monitor aria-hidden="true" size={18} /></span>
          <div>
            <h2 id="appearance-title">Appearance</h2>
            <p>Choose a theme for this device.</p>
          </div>
        </div>
        <Card className="settings-card">
          <div className="settings-row">
            <div>
              <strong>Theme</strong>
              <p>System follows your device preference. Light and Dark stay fixed.</p>
            </div>
            <ThemeControl />
          </div>
        </Card>
      </section>

      <section aria-labelledby="privacy-title" className="settings-section">
        <div className="settings-section-heading">
          <span className="settings-section-icon"><ShieldCheck aria-hidden="true" size={18} /></span>
          <div>
            <h2 id="privacy-title">Privacy and storage</h2>
            <p>How the current foundation handles your data.</p>
          </div>
        </div>
        <Card className="settings-card">
          <div className="settings-row settings-row-start">
            <div>
              <strong>Local-first foundation</strong>
              <p>
                Handwriting data stays in this browser unless you connect an account and explicitly enable Cloud Sync.
              </p>
            </div>
            <span className="settings-tag">Local-first</span>
          </div>
        </Card>
      </section>

      <BackupSettings />
      <CloudSyncSettings />
    </section>
  );
}
