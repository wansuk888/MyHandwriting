import type { HTMLAttributes, ReactNode } from "react";

type BadgeTone = "neutral" | "success" | "warning" | "danger";

type BadgeProps = HTMLAttributes<HTMLSpanElement> & {
  children: ReactNode;
  tone?: BadgeTone;
};

export function Badge({ children, className = "", tone = "neutral", ...props }: BadgeProps) {
  return (
    <span className={`status-badge status-badge-${tone} ${className}`.trim()} {...props}>
      <span aria-hidden="true" className="status-badge-dot" />
      {children}
    </span>
  );
}
