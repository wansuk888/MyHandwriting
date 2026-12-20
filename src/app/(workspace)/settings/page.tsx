import { Monitor, ShieldCheck } from "lucide-react";
import { ThemeControl } from "@/components/app-shell/theme-control";
import { Card } from "@/components/ui/card";

export default function SettingsPage() {
  return (
    <section className="page-stack">
      <div className="page-heading">
        <div>
          <p className="eyebrow">PREFERENCES</p>
          <h1>Settings</h1>
          <p className="page-description">
            Choose how the workspace looks. Other settings will appear as their features are built.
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
                Data collection and cloud sync are not implemented yet. This foundation does not
                upload handwriting samples to a cloud service.
              </p>
            </div>
            <span className="settings-tag">Local only</span>
          </div>
        </Card>
      </section>
    </section>
  );
}
