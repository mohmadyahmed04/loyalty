import * as React from "react";
import { cn } from "@/lib/utils";

export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "rounded-2xl border border-[#E2E8F0] bg-white text-[#142431] shadow-xs",
        className,
      )}
      {...props}
    />
  );
}

export function CardHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("flex flex-col space-y-1.5 p-5 sm:p-6", className)} {...props} />;
}

export function CardTitle({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h3
      className={cn("text-base font-semibold leading-none tracking-tight text-[#142431]", className)}
      {...props}
    />
  );
}

export function CardDescription({
  className,
  ...props
}: React.HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn("text-sm text-[#64748B]", className)} {...props} />;
}

export function CardContent({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("p-5 pt-0 sm:p-6 sm:pt-0", className)} {...props} />;
}

export function Badge({
  className,
  variant = "neutral",
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & {
  variant?: "neutral" | "success" | "warning" | "danger" | "indigo" | "brand" | "gold";
}) {
  const styles = {
    neutral: "bg-slate-100 text-slate-700 border-[#E2E8F0]",
    success: "bg-emerald-50 text-[#16805D] border-emerald-200",
    warning: "bg-amber-50 text-[#925E14] border-amber-200",
    danger: "bg-rose-50 text-[#DC3545] border-rose-200",
    indigo: "bg-[#123E5C]/8 text-[#123E5C] border-[#123E5C]/20",
    brand: "bg-[#123E5C]/8 text-[#123E5C] border-[#123E5C]/20",
    gold: "bg-[#E4AD45]/18 text-[#7A5611] border-[#E4AD45]/45",
  }[variant];

  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium",
        styles,
        className,
      )}
      {...props}
    />
  );
}
