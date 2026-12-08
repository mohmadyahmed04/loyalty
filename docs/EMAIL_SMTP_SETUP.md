# RECALL SaaS — Zero-Cost Dual-Provider Email Architecture

RECALL uses a zero-cost, custom-domain-free dual-provider email setup so both admin payment alerts and external merchant activation invitations work reliably on the `*.vercel.app` URL:

| Purpose | Provider | Environment Variables |
| --- | --- | --- |
| **Admin Payment Alerts** (`mohmadyahmed04@gmail.com`) | **Resend** | `ADMIN_EMAIL_PROVIDER=resend`, `RESEND_API_KEY`, `ADMIN_EMAIL`, `EMAIL_FROM=onboarding@resend.dev` |
| **Merchant Activation & Decision Emails** (external merchant addresses) | **Gmail SMTP** | `MERCHANT_EMAIL_PROVIDER=smtp`, `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=465`, `SMTP_SECURE=true`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM_NAME=RECALL Accounts`, `SMTP_FROM_EMAIL` |

---

## 1. Why Dual-Provider?

- Resend's sandbox sender (`onboarding@resend.dev`) only delivers to the Resend account owner's verified email (`mohmadyahmed04@gmail.com`) unless a paid custom domain is verified.
- By routing **admin payment alerts** through **Resend** and **merchant activation emails** through **Gmail SMTP** using a Google App Password, external merchants receive their single-use `/merchant-invite/[token]` activation links directly without needing a custom domain or paid email plan.
- Duplicate invitation guard: `/api/public/merchant-invite/accept` creates the merchant Supabase user with `email_confirm: true`, so Supabase Auth does **not** send a duplicate invitation email.

---

## 2. How to Create a Gmail App Password (Free)

1. Create or choose a dedicated Gmail account for sending merchant notifications (for example, `recall.accounts@gmail.com` or your business Gmail).
2. Enable **2-Step Verification** on that Google Account (`Google Account → Security → 2-Step Verification`).
3. Visit **App Passwords** (`Google Account → Security → 2-Step Verification → App passwords` or `https://myaccount.google.com/apppasswords`).
4. Create a new App Password (label it `RECALL Vercel SMTP`).
5. Copy the 16-character App Password (remove spaces when pasting into `SMTP_PASSWORD`).

---

## 3. Configure Vercel Environment Variables

In your Vercel Project (`Settings → Environment Variables`, Production + Preview):

```env
ADMIN_EMAIL_PROVIDER=resend
MERCHANT_EMAIL_PROVIDER=smtp
SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_SECURE=true
SMTP_FROM_NAME=RECALL Accounts
SMTP_USER=your-sender-gmail@gmail.com
SMTP_FROM_EMAIL=your-sender-gmail@gmail.com
SMTP_PASSWORD=your-16-char-google-app-password
```

Never commit `SMTP_PASSWORD` or `RESEND_API_KEY` to GitHub.

---

## 4. Optional: Supabase Custom SMTP

Because RECALL generates single-use `/merchant-invite/[token]` activation links directly in the backend and sets `email_confirm: true` on account creation, merchant onboarding works without Supabase sending emails. If you later enable Supabase password-reset emails (`Auth → SMTP Settings`), enter the same `smtp.gmail.com`, port `465`, `SMTP_USER`, and Google App Password there as well.

---

## 5. Admin Fallback & Manual Resend

- Every approval and manual resend records a job in `notification_jobs` (`MERCHANT_INVITE`) and a delivery log in `notification_logs` (`EMAIL`).
- If `SMTP_USER` / `SMTP_PASSWORD` are missing or Gmail SMTP rejects/times out, RECALL **does not** mark delivery as succeeded and **never** blocks approval: Super Admin (`/admin/payments`) retains the **"إعادة إرسال رابط التفعيل" / "Resend Activation Email"** button (rate-limited to 5 attempts/hour per payment) and the single-use `invitationUrl` copy box.
