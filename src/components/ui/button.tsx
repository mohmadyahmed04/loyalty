import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[10px] text-sm font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#123E5C] focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 cursor-pointer active:scale-[0.99]",
  {
    variants: {
      variant: {
        default: "bg-[#142431] text-white shadow-xs hover:bg-[#123E5C]",
        primary: "bg-[#123E5C] text-white shadow-xs hover:bg-[#0E314A]",
        secondary:
          "bg-[#F1F5F9] text-[#142431] hover:bg-[#E2E8F0] border border-[#E2E8F0]",
        outline:
          "border border-[#E2E8F0] bg-white text-[#123E5C] hover:bg-[#F8F9FB] shadow-xs",
        ghost: "text-[#142431] hover:bg-[#F1F5F9]",
        destructive: "bg-[#DC3545] text-white shadow-xs hover:bg-[#BB2D3B]",
        gold: "bg-[#E4AD45] text-[#142431] shadow-xs hover:bg-[#D49D35]",
      },
      size: {
        default: "h-10 px-4 py-2",
        sm: "h-8.5 rounded-lg px-3 text-xs",
        lg: "h-11 rounded-xl px-6 text-base",
        icon: "h-9 w-9",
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
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    );
  },
);
Button.displayName = "Button";
