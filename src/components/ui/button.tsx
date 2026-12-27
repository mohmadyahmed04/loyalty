import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[var(--radius-md)] text-sm font-semibold transition-all duration-[180ms] ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 cursor-pointer active:scale-[0.98]",
  {
    variants: {
      variant: {
        default:
          "bg-[var(--brand-ink)] text-white shadow-[var(--shadow-card)] hover:bg-[#242B3E]",
        primary:
          "bg-[var(--brand-primary)] text-white shadow-[var(--shadow-card)] hover:bg-[var(--brand-primary-hover)] hover:shadow-[var(--shadow-interactive)]",
        secondary:
          "bg-[var(--brand-lavender-soft)] text-[var(--brand-primary)] border border-[var(--brand-lavender)]/25 hover:bg-[#E7E0FF]",
        outline:
          "border border-[var(--border)] bg-[var(--surface)] text-[var(--brand-ink)] hover:bg-[var(--background)] hover:border-[var(--brand-lavender)]/50",
        ghost: "text-[var(--brand-ink)] hover:bg-[var(--brand-lavender-soft)]/70",
        destructive:
          "bg-[var(--destructive)] text-white shadow-[var(--shadow-card)] hover:bg-[#C13A3A]",
        gold:
          "bg-[var(--accent-sunshine)] text-[var(--brand-ink)] shadow-[var(--shadow-card)] hover:bg-[#F5BC42]",
      },
      size: {
        default: "min-h-[46px] h-[48px] px-5 py-2.5",
        sm: "min-h-[38px] h-9 rounded-[10px] px-3.5 text-xs",
        lg: "min-h-[52px] h-[52px] rounded-[var(--radius-lg)] px-6 text-[15px]",
        icon: "h-11 w-11 rounded-[var(--radius-md)]",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  loading?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, loading = false, disabled, children, ...props }, ref) => {
    if (asChild) {
      return (
        <Slot
          className={cn(buttonVariants({ variant, size, className }))}
          ref={ref}
          {...props}
        >
          {children}
        </Slot>
      );
    }
    return (
      <button
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        disabled={disabled || loading}
        aria-busy={loading || undefined}
        {...props}
      >
        {loading && <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />}
        {children}
      </button>
    );
  },
);
Button.displayName = "Button";
