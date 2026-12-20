import { ArrowUpRight, CircleDashed } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";

type PlaceholderPageProps = Readonly<{
  title: string;
  description: string;
  status?: string;
}>;

export function PlaceholderPage({ description, status = "Coming later", title }: PlaceholderPageProps) {
  return (
    <section className="page-stack">
      <div className="page-heading">
        <div>
          <p className="eyebrow">MYHANDWRITING WORKSPACE</p>
          <h1>{title}</h1>
          <p className="page-description">{description}</p>
        </div>
        <Badge>{status}</Badge>
      </div>
      <Card className="placeholder-card">
        <div className="placeholder-icon"><CircleDashed aria-hidden="true" size={23} /></div>
        <div className="placeholder-copy">
          <h2>This area is not active yet</h2>
          <p>
            The interface will be added when its underlying workflow is ready. No sample data or
            unfinished actions are being presented as working features.
          </p>
          <span className="placeholder-note">
            <ArrowUpRight aria-hidden="true" size={14} />
            Available in a later development step
          </span>
        </div>
      </Card>
    </section>
  );
}
