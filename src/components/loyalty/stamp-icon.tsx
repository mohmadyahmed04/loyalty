"use client";

import {
  Coffee,
  Star,
  Heart,
  Gift,
  Scissors,
  Car,
  Utensils,
  Pizza,
  Dumbbell,
  Check,
} from "lucide-react";
import type { StampIconKey } from "@/lib/loyalty/types";

export const STAMP_ICON_LABELS: Record<StampIconKey, { en: string; ar: string }> = {
  coffee: { en: "Coffee Cup", ar: "كوب قهوة" },
  star: { en: "Star", ar: "نجمة" },
  heart: { en: "Heart", ar: "قلب" },
  gift: { en: "Gift", ar: "هدية" },
  scissors: { en: "Scissors", ar: "مقص" },
  car: { en: "Car", ar: "سيارة" },
  burger: { en: "Burger / Meal", ar: "وجبة" },
  pizza: { en: "Pizza", ar: "بيتزا" },
  dumbbell: { en: "Dumbbell", ar: "دامبل" },
  check: { en: "Checkmark", ar: "علامة صح" },
};

export function StampIcon({
  icon,
  className = "h-4 w-4",
}: {
  icon: StampIconKey;
  className?: string;
}) {
  switch (icon) {
    case "coffee":
      return <Coffee className={className} />;
    case "star":
      return <Star className={className} />;
    case "heart":
      return <Heart className={className} />;
    case "gift":
      return <Gift className={className} />;
    case "scissors":
      return <Scissors className={className} />;
    case "car":
      return <Car className={className} />;
    case "burger":
      return <Utensils className={className} />;
    case "pizza":
      return <Pizza className={className} />;
    case "dumbbell":
      return <Dumbbell className={className} />;
    case "check":
    default:
      return <Check className={className} />;
  }
}
