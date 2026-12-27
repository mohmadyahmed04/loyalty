import * as React from "react";
import { cn } from "@/lib/utils";

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  hasError?: boolean;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, hasError = false, ...props }, ref) => {
    return (
      <input
        type={type}
        aria-invalid={hasError || undefined}
        className={cn(
          "flex h-11 w-full rounded-[var(--radius-md)] border bg-[var(--surface)] px-3.5 py-2 text-sm text-[var(--foreground)] transition-colors file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-[var(--muted-foreground)]/75 focus-visible:outline-none focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-50",
          hasError
            ? "border-[var(--destructive)] focus-visible:border-[var(--destructive)] focus-visible:ring-[var(--destructive)]/20"
            : "border-[var(--border)] focus-visible:border-[var(--brand-primary)] focus-visible:ring-[var(--brand-primary)]/20",
          className,
        )}
        ref={ref}
        {...props}
      />
    );
  },
);
Input.displayName = "Input";

export const Select = React.forwardRef<
  HTMLSelectElement,
  React.SelectHTMLAttributes<HTMLSelectElement> & { hasError?: boolean }
>(({ className, children, hasError = false, ...props }, ref) => {
  return (
    <select
      ref={ref}
      aria-invalid={hasError || undefined}
      className={cn(
        "flex h-11 w-full rounded-[var(--radius-md)] border bg-[var(--surface)] px-3.5 py-2 text-sm text-[var(--foreground)] transition-colors focus-visible:outline-none focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-50",
        hasError
          ? "border-[var(--destructive)] focus-visible:border-[var(--destructive)] focus-visible:ring-[var(--destructive)]/20"
          : "border-[var(--border)] focus-visible:border-[var(--brand-primary)] focus-visible:ring-[var(--brand-primary)]/20",
        className,
      )}
      {...props}
    >
      {children}
    </select>
  );
});
Select.displayName = "Select";

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement> & { hasError?: boolean }
>(({ className, hasError = false, ...props }, ref) => {
  return (
    <textarea
      aria-invalid={hasError || undefined}
      className={cn(
        "flex min-h-[88px] w-full rounded-[var(--radius-md)] border bg-[var(--surface)] px-3.5 py-2.5 text-sm text-[var(--foreground)] transition-colors placeholder:text-[var(--muted-foreground)]/75 focus-visible:outline-none focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-50",
        hasError
          ? "border-[var(--destructive)] focus-visible:border-[var(--destructive)] focus-visible:ring-[var(--destructive)]/20"
          : "border-[var(--border)] focus-visible:border-[var(--brand-primary)] focus-visible:ring-[var(--brand-primary)]/20",
        className,
      )}
      ref={ref}
      {...props}
    />
  );
});
Textarea.displayName = "Textarea";

export const Label = React.forwardRef<
  HTMLLabelElement,
  React.LabelHTMLAttributes<HTMLLabelElement>
>(({ className, ...props }, ref) => (
  <label
    ref={ref}
    className={cn("text-xs font-semibold tracking-tight text-[var(--foreground)]", className)}
    {...props}
  />
));
Label.displayName = "Label";

export function FieldHint({
  className,
  ...props
}: React.HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn("text-xs text-[var(--muted-foreground)]", className)} {...props} />;
}

export function FieldError({
  className,
  ...props
}: React.HTMLAttributes<HTMLParagraphElement>) {
  return (
    <p
      role="alert"
      className={cn("text-xs font-medium text-[var(--destructive)]", className)}
      {...props}
    />
  );
}
