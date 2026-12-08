# Recall — Brand Identity & UI Design System Guidelines

## 1. Brand Foundation

- **Brand Name:** Recall
- **Industry:** SaaS / Customer Loyalty / Customer Retention / Retail Technology
- **English Tagline:** *Every Visit Matters.*
- **Arabic Tagline:** *كل زيارة بداية لزيارة تانية.*
- **Core Marketing Message:** *خلي عميلك يرجعلك تاني.*
- **Personality:** Intelligent, trustworthy, modern, premium, simple, friendly, growth-oriented, and customer-centric.

---

## 2. Logo Usage & Asset Inventory

The Recall mark pairs a geometric **R** in Primary Blue (`#123E5C`) with a golden customer symbol, an upward return arrow, and two subtle sparkles in Reward Gold (`#E4AD45`), paired with the bold **Recall** wordmark.

### Asset Structure (`public/brand/`)

| File | Purpose |
| --- | --- |
| `public/brand/recall-logo.svg` | Primary vertical lockup (mark + wordmark) |
| `public/brand/recall-logo-light.svg` | Horizontal lockup for light surfaces |
| `public/brand/recall-logo-dark.svg` | Horizontal lockup for dark navy surfaces (`#123E5C` / `#142431`) |
| `public/brand/recall-logo-mono.svg` | Single-color (`currentColor`) lockup |
| `public/brand/recall-icon.svg` | Standalone R mark for compact spaces & favicons |
| `public/brand/recall-logo.png` | Transparent PNG (512×512) for emails & legacy clients |
| `public/brand/favicon.ico` | Multi-resolution favicon (16/32/48px, mirrored in `src/app/favicon.ico`) |
| `public/brand/apple-touch-icon.png` | 180×180 iOS home screen icon (mirrored in `src/app/apple-icon.png`) |
| `public/brand/og-image.png` | 1200×630 Open Graph social share banner |

### Rules

- Maintain minimum clear space equal to `0.25×` the mark height around all sides.
- Never stretch, rotate, apply drop-shadows, or arbitrarily recolor the mark.
- Do not place the light-mode logo on dark backgrounds; use `recall-logo-dark.svg` (`theme="dark"` in `<RecallLogo />`).

---

## 3. Color System & Semantic Tokens

Defined in `src/app/globals.css` and `src/config/brand.ts`:

| Token | Hex | Usage |
| --- | --- | --- |
| `--brand-primary` | `#123E5C` | Primary CTAs, active navigation, headers, focus rings |
| `--brand-accent` | `#E4AD45` | Reward highlights, milestones, subtle premium accents |
| `--brand-secondary` | `#8196A5` | Secondary icons, supportive UI accents |
| `--brand-navy` | `#142431` | Primary dark headings, Super Admin header, dark cards |
| `--background` | `#F8F9FB` | Global Cloud White page canvas |
| `--surface` | `#FFFFFF` | Cards, inputs, sidebars, dialogs |
| `--muted-foreground` | `#64748B` | Captions, secondary body copy |
| `--border` | `#E2E8F0` | Subtle 1px dividers and card borders |
| `--success` | `#16805D` | Verified payments, active subscriptions, redeemed rewards |
| `--warning` | `#B7791F` | Pending reviews, approaching limits |
| `--destructive` | `#DC3545` | Errors, rejections, destructive actions |
| `--info` | `#2563EB` | Informational notices |

**Contrast Rule:** Never place `#E4AD45` text directly on white backgrounds. Use `#142431` text on `#E4AD45` fills (`variant="gold"`), or `#7A5611` on `#E4AD45/18` tinted badges.

---

## 4. Typography & Spacing

- **Arabic:** `Cairo` (weights 400–800, `display: swap`, prioritized when `html[dir="rtl"]`)
- **English:** `Plus Jakarta Sans` (weights 400–800, `display: swap`, prioritized when `html[dir="ltr"]`)
- **Numeric Metrics:** Apply `tabular-nums` for analytics counters, visit counts, and EGP amounts.
- **Border Radius:**
  - Small controls & badges: `8px` (`rounded-lg`) / pill (`rounded-full`)
  - Buttons & inputs: `10px` (`rounded-[10px]`)
  - Dashboard cards & dialogs: `16px` (`rounded-2xl`)
  - Loyalty & promotional cards: `20–24px` (`rounded-2xl` / `rounded-3xl`)

---

## 5. Merchant Loyalty Card Branding Rule

Customer-facing loyalty cards (`/join/[slug]` and `/card/[token]`) **belong to the merchant**:

- Recall's blue/gold theme **must never** overwrite a merchant's chosen background color, accent color, logo, reward copy, or stamp design.
- Recall appears only as a discreet **`Powered by Recall`** footer outside the merchant card container.
- Customer QR codes must always remain crisp, high-contrast, and unobstructed.
