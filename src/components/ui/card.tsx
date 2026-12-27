import * as React from "react";
import { cn } from "@/lib/utils";

export type CardVariant = "standard" | "interactive" | "highlight" | "reward" | "loyalty";

const CARD_VARIANT_STYLES: Record<CardVariant, string> = {
  standard:
    "rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground)] shadow-[var(--shadow-card)]",
  interactive:
    "rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground)] shadow-[var(--shadow-card)] transition-all duration-[180ms] ease-out hover:border-[var(--brand-lavender)]/60 hover:shadow-[var(--shadow-interactive)] hover:-translate-y-0.5",
  highlight:
    "rounded-[var(--radius-lg)] border border-[var(--brand-lavender)]/30 bg-[var(--brand-lavender-soft)]/60 text-[var(--foreground)]",
  reward:
    "rounded-[var(--radius-lg)] border border-[var(--accent-sunshine)]/60 bg-[var(--warning-bg)] text-[var(--foreground)]",
  loyalty:
    "rounded-[var(--radius-xl)] border border-black/10 text-[var(--foreground)] shadow-[var(--shadow-elevated)]",
};

export function Card({
  className,
  variant = "standard",
  ...props
}: React.HTMLAttributes<HTMLDivElement> & { variant?: CardVariant }) {
  return <div className={cn(CARD_VARIANT_STYLES[variant], className)} {...props} />;
}

export function CardHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("flex flex-col space-y-1.5 p-5 sm:p-6", className)} {...props} />;
}

export function CardTitle({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h3
      className={cn(
        "text-base font-semibold leading-snug tracking-tight text-[var(--foreground)]",
        className,
      )}
      {...props}
    />
  );
}

export function CardDescription({
  className,
  ...props
}: React.HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn("text-sm text-[var(--muted-foreground)]", className)} {...props} />;
}

export function CardContent({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("p-5 pt-0 sm:p-6 sm:pt-0", className)} {...props} />;
}

export type BadgeVariant =
  | "neutral"
  | "active"
  | "inactive"
  | "success"
  | "warning"
  | "danger"
  | "error"
  | "info"
  | "new"
  | "indigo"
  | "brand"
  | "gold";

const BADGE_STYLES: Record<BadgeVariant, string> = {
  neutral: "bg-[var(--muted)] text-[#4B5268] border-[var(--border)]",
  inactive: "bg-[var(--muted)] text-[var(--muted-foreground)] border-[var(--border)]",
  active: "bg-[var(--success-bg)] text-[var(--success)] border-[var(--accent-mint)]/50",
  success: "bg-[var(--success-bg)] text-[var(--success)] border-[var(--accent-mint)]/50",
  warning: "bg-[var(--warning-bg)] text-[var(--warning)] border-[var(--accent-sunshine)]/60",
  danger: "bg-[var(--destructive-bg)] text-[var(--destructive)] border-[var(--destructive)]/25",
  error: "bg-[var(--destructive-bg)] text-[var(--destructive)] border-[var(--destructive)]/25",
  info: "bg-[var(--info-bg)] text-[var(--info)] border-[var(--info)]/25",
  new: "bg-[#FFF0EE] text-[#B83B32] border-[var(--accent-coral)]/45",
  indigo: "bg-[var(--brand-lavender-soft)] text-[var(--brand-primary)] border-[var(--brand-lavender)]/30",
  brand: "bg-[var(--brand-lavender-soft)] text-[var(--brand-primary)] border-[var(--brand-lavender)]/30",
  gold: "bg-[var(--warning-bg)] text-[var(--warning)] border-[var(--accent-sunshine)]/65",
};

export function Badge({
  className,
  variant = "neutral",
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & {
  variant?: BadgeVariant;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-[var(--radius-pill)] border px-2.5 py-0.5 text-xs font-semibold",
        BADGE_STYLES[variant],
        className,
      )}
      {...props}
    />
  );
}
