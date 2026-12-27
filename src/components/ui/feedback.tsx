"use client";

import * as React from "react";
import { AlertCircle, AlertTriangle, CheckCircle2, Info } from "lucide-react";
import { cn } from "@/lib/utils";

export function ProgressBar({
  value,
  max,
  tone = "brand",
  className,
  label,
}: {
  value: number;
  max: number;
  tone?: "brand" | "mint" | "sunshine";
  className?: string;
  label?: string;
}) {
  const safeMax = Math.max(1, max);
  const clamped = Math.min(safeMax, Math.max(0, value));
  const pct = Math.round((clamped / safeMax) * 100);

  const fillClass = {
    brand: "bg-[var(--brand-primary)]",
    mint: "bg-[var(--accent-mint)]",
    sunshine: "bg-[var(--accent-sunshine)]",
  }[tone];

  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={clamped}
      aria-valuemin={0}
      aria-valuemax={safeMax}
      className={cn(
        "h-2.5 w-full overflow-hidden rounded-[var(--radius-pill)] bg-[var(--muted)]",
        className,
      )}
    >
      <div
        className={cn(
          "h-full rounded-[var(--radius-pill)] transition-all duration-[450ms] ease-[var(--ease-recall)]",
          fillClass,
        )}
        style={{ width: `${Math.max(clamped > 0 ? 5 : 0, pct)}%` }}
      />
    </div>
  );
}

export function InlineAlert({
  tone = "info",
  title,
  children,
  className,
}: {
  tone?: "success" | "warning" | "error" | "info";
  title?: string;
  children: React.ReactNode;
  className?: string;
}) {
  const config = {
    success: {
      box: "border-[var(--accent-mint)]/55 bg-[var(--success-bg)] text-[var(--success)]",
      Icon: CheckCircle2,
      role: "status" as const,
    },
    warning: {
      box: "border-[var(--accent-sunshine)]/60 bg-[var(--warning-bg)] text-[var(--warning)]",
      Icon: AlertTriangle,
      role: "status" as const,
    },
    error: {
      box: "border-[var(--destructive)]/30 bg-[var(--destructive-bg)] text-[var(--destructive)]",
      Icon: AlertCircle,
      role: "alert" as const,
    },
    info: {
      box: "border-[var(--info)]/30 bg-[var(--info-bg)] text-[var(--info)]",
      Icon: Info,
      role: "status" as const,
    },
  }[tone];

  const Icon = config.Icon;

  return (
    <div
      role={config.role}
      className={cn(
        "flex items-start gap-2.5 rounded-[var(--radius-md)] border p-3.5 text-xs leading-relaxed",
        config.box,
        className,
      )}
    >
      <Icon className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
      <div className="min-w-0 space-y-0.5">
        {title && <p className="font-bold">{title}</p>}
        <div>{children}</div>
      </div>
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-8 text-center space-y-3 animate-recall-fade-up",
        className,
      )}
    >
      {icon && (
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-[var(--radius-lg)] bg-[var(--brand-lavender-soft)] text-[var(--brand-primary)]">
          {icon}
        </div>
      )}
      <div className="space-y-1 max-w-md mx-auto">
        <h3 className="text-base font-bold text-[var(--foreground)]">{title}</h3>
        {description && (
          <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">{description}</p>
        )}
      </div>
      {action && <div className="pt-1">{action}</div>}
    </div>
  );
}

export function LoadingSkeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn("animate-pulse rounded-[var(--radius-md)] bg-[var(--muted)]", className)}
    />
  );
}

const CONFETTI_PIECES = [
  { left: "12%", color: "#6555DC", x: "-22px", rot: "-220deg", delay: "0ms" },
  { left: "20%", color: "#FFC857", x: "18px", rot: "200deg", delay: "40ms" },
  { left: "28%", color: "#6DD6B0", x: "-14px", rot: "260deg", delay: "80ms" },
  { left: "36%", color: "#FF8278", x: "24px", rot: "-180deg", delay: "20ms" },
  { left: "44%", color: "#8779EE", x: "-18px", rot: "240deg", delay: "60ms" },
  { left: "52%", color: "#FFC857", x: "14px", rot: "-260deg", delay: "10ms" },
  { left: "60%", color: "#6DD6B0", x: "-20px", rot: "190deg", delay: "70ms" },
  { left: "68%", color: "#6555DC", x: "20px", rot: "-210deg", delay: "30ms" },
  { left: "76%", color: "#FF8278", x: "-16px", rot: "250deg", delay: "90ms" },
  { left: "84%", color: "#FFC857", x: "16px", rot: "-200deg", delay: "50ms" },
];

/**
 * Short celebratory confetti burst strictly for reward unlock and milestone completion moments.
 * Respects prefers-reduced-motion automatically via CSS media query and hides after 850ms.
 */
export function CelebrationBurst({ active }: { active: boolean }) {
  const [visible, setVisible] = React.useState(active);

  React.useEffect(() => {
    if (!active) {
      setVisible(false);
      return;
    }
    setVisible(true);
    const timer = window.setTimeout(() => setVisible(false), 900);
    return () => window.clearTimeout(timer);
  }, [active]);

  if (!visible) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 top-0 h-28 overflow-hidden z-20"
    >
      {CONFETTI_PIECES.map((piece, idx) => (
        <span
          key={idx}
          className="animate-recall-confetti absolute top-1 block h-2 w-2 rounded-xs"
          style={
            {
              left: piece.left,
              backgroundColor: piece.color,
              animationDelay: piece.delay,
              "--confetti-x": piece.x,
              "--confetti-rot": piece.rot,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}
