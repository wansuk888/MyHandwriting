import type { ReactNode } from "react";
import { AlertCircle, LoaderCircle, type LucideIcon } from "lucide-react";

type EmptyStateProps = Readonly<{
  title: string;
  description: string;
  icon?: LucideIcon;
  action?: ReactNode;
}>;

export function EmptyState({ action, description, icon: Icon, title }: EmptyStateProps) {
  return (
    <div className="empty-state">
      {Icon && <span className="empty-state-icon"><Icon aria-hidden="true" size={22} /></span>}
      <h2>{title}</h2>
      <p>{description}</p>
      {action && <div className="empty-state-action">{action}</div>}
    </div>
  );
}

export function LoadingState({ label = "Loading" }: Readonly<{ label?: string }>) {
  return (
    <div aria-live="polite" className="state-message" role="status">
      <LoaderCircle aria-hidden="true" className="loading-spinner" size={19} />
      <span>{label}</span>
    </div>
  );
}

export function ErrorState({
  action,
  description,
  title = "Something went wrong",
}: Readonly<{ title?: string; description: string; action?: ReactNode }>) {
  return (
    <div className="state-message state-message-error" role="alert">
      <AlertCircle aria-hidden="true" size={20} />
      <div>
        <strong>{title}</strong>
        <p>{description}</p>
        {action && <div className="state-action">{action}</div>}
      </div>
    </div>
  );
}
