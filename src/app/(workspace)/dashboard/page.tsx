import Link from "next/link";
import { ArrowRight, FilePenLine, Grid2X2, Wand2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/states";

const workflowSteps = [
  { number: "01", icon: FilePenLine, title: "Collect", description: "Write genuine samples to build your personal dataset." },
  { number: "02", icon: Grid2X2, title: "Organize", description: "Review glyphs and track which characters you have collected." },
  { number: "03", icon: Wand2, title: "Create", description: "Use your dataset in the Studio when rendering is ready." },
];

export default function DashboardPage() {
  return (
    <section className="page-stack">
      <div className="page-heading">
        <div>
          <p className="eyebrow">PERSONAL WORKSPACE</p>
          <h1>Your handwriting, organized.</h1>
          <p className="page-description">
            A private space to collect, manage, and eventually use your own handwriting.
          </p>
        </div>
        <Badge tone="success">Local workspace</Badge>
      </div>

      <section aria-labelledby="welcome-title" className="welcome-panel">
        <div className="welcome-copy">
          <p className="welcome-kicker">GETTING STARTED</p>
          <h2 id="welcome-title">Build a type system that starts with your own hand.</h2>
          <p>
            Begin with real writing samples. Your collection will become the foundation for the
            glyph library, Studio preview, and future font tools.
          </p>
          <Link className="button button-primary welcome-action" href="/collect">
            Start collecting
            <ArrowRight aria-hidden="true" size={17} />
          </Link>
        </div>
        <div aria-hidden="true" className="welcome-art">
          <div className="art-sheet">
            <span className="art-sheet-label">YOUR DATASET</span>
            <span className="art-line art-line-long" />
            <span className="art-line art-line-medium" />
            <span className="art-line art-line-short" />
            <span className="art-divider" />
            <span className="art-line art-line-medium" />
            <span className="art-line art-line-long" />
          </div>
          <div className="art-orbit art-orbit-one" />
          <div className="art-orbit art-orbit-two" />
        </div>
      </section>

      <section aria-labelledby="empty-dataset-title" className="dashboard-section">
        <div className="section-heading">
          <div>
            <p className="eyebrow">YOUR COLLECTION</p>
            <h2 id="empty-dataset-title">Dataset overview</h2>
          </div>
          <span className="section-caption">No saved samples yet</span>
        </div>
        <div className="empty-surface">
          <EmptyState
            description="Once you save your first handwriting sample, its real data will appear here. Nothing is pre-filled."
            icon={FilePenLine}
            title="Your dataset is empty"
            action={
              <Link className="button button-secondary button-sm" href="/collect">
                Go to Collect
                <ArrowRight aria-hidden="true" size={15} />
              </Link>
            }
          />
        </div>
      </section>

      <section aria-labelledby="workflow-title" className="dashboard-section">
        <div className="section-heading">
          <div>
            <p className="eyebrow">THE WORKFLOW</p>
            <h2 id="workflow-title">From handwriting to type</h2>
          </div>
        </div>
        <div className="workflow-grid">
          {workflowSteps.map((step) => {
            const Icon = step.icon;
            return (
              <article className="workflow-card" key={step.number}>
                <div className="workflow-card-top">
                  <span className="workflow-number">{step.number}</span>
                  <Icon aria-hidden="true" size={19} />
                </div>
                <h3>{step.title}</h3>
                <p>{step.description}</p>
              </article>
            );
          })}
        </div>
      </section>
    </section>
  );
}
