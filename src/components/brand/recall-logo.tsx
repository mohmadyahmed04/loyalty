import * as React from "react";
import { cn } from "@/lib/utils";

export interface RecallLogoProps {
  variant?: "horizontal" | "vertical" | "icon";
  theme?: "light" | "dark" | "mono";
  size?: "sm" | "md" | "lg";
  className?: string;
}

const ICON_SIZES = {
  sm: "h-7 w-7",
  md: "h-9 w-9",
  lg: "h-11 w-11",
};

const TEXT_SIZES = {
  sm: "text-base",
  md: "text-xl",
  lg: "text-2xl",
};

export function RecallMark({
  theme = "light",
  className,
}: {
  theme?: "light" | "dark" | "mono";
  className?: string;
}) {
  const letterFill =
    theme === "dark" ? "#FFFFFF" : theme === "mono" ? "currentColor" : "#123E5C";
  const accentFill = theme === "mono" ? "currentColor" : "#E4AD45";

  return (
    <svg
      viewBox="0 0 120 120"
      fill="none"
      className={cn("shrink-0", className)}
      role="img"
      aria-label="Recall"
    >
      <path
        d="M30 22C30 18.6863 32.6863 16 36 16H64C81.6731 16 94 27.2 94 44.5C94 56.8 87.2 66.2 76.2 70.4L91.8 97.5C93.2 100 91.4 103 88.5 103H75.2C73.1 103 71.2 101.8 70.2 99.9L56.8 73.5H47V99C47 101.209 45.2091 103 43 103H34C31.7909 103 30 101.209 30 99V22ZM47 32V59.5H62.5C71.5 59.5 77 53.8 77 45.5C77 37.2 71.5 32 62.5 32H47Z"
        fill={letterFill}
      />
      <circle
        cx="62"
        cy="41.5"
        r="5.5"
        fill={accentFill}
        opacity={theme === "mono" ? 0.85 : 1}
      />
      <path
        d="M51 56C51 50.8 55.9 47.5 62 47.5C68.1 47.5 73 50.8 73 56C73 57.1 72.1 58 71 58H53C51.9 58 51 57.1 51 56Z"
        fill={accentFill}
        opacity={theme === "mono" ? 0.85 : 1}
      />
      <path
        d="M25 63C17.5 73 20.5 88.5 41 91.5C59 94.2 79 84 91.5 67.5L85.5 63.5L103 55.5L101.5 74.5L95.8 70.6C82.5 89.2 60.5 101.2 39.2 98.2C14.8 94.8 11.2 75.5 25 63Z"
        fill={accentFill}
      />
      {theme !== "mono" && (
        <>
          <path
            d="M97 9L99.4 15.6L106 18L99.4 20.4L97 27L94.6 20.4L88 18L94.6 15.6L97 9Z"
            fill={accentFill}
          />
          <path
            d="M108 25L109.4 28.6L113 30L109.4 31.4L108 35L106.6 31.4L103 30L106.6 28.6L108 25Z"
            fill={accentFill}
          />
        </>
      )}
    </svg>
  );
}

export function RecallLogo({
  variant = "horizontal",
  theme = "light",
  size = "md",
  className,
}: RecallLogoProps) {
  if (variant === "icon") {
    return <RecallMark theme={theme} className={cn(ICON_SIZES[size], className)} />;
  }

  const textColor =
    theme === "dark"
      ? "text-white"
      : theme === "mono"
        ? "text-current"
        : "text-[#123E5C]";

  return (
    <span
      dir="ltr"
      className={cn(
        "inline-flex items-center select-none",
        variant === "vertical" ? "flex-col gap-1.5" : "gap-2",
        className,
      )}
    >
      <RecallMark theme={theme} className={ICON_SIZES[size]} />
      <span
        className={cn(
          "font-extrabold tracking-tight leading-none",
          TEXT_SIZES[size],
          textColor,
        )}
      >
        Recall
      </span>
    </span>
  );
}
