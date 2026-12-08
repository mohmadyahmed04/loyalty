-- RECALL SaaS Upgrade: Isolated Environments, Starter Plan Enforcement, Payment-Gated Onboarding,
-- Manual InstaPay Verification Queue, Subscription Lifecycle & Automation Readiness.
-- Non-destructive migration: preserves all existing merchant, program, customer, visit & reward records.

-- =============================================================================
-- 1. PLANS & PLATFORM SETTINGS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE CHECK (code ~ '^[a-z0-9_]{2,40}$'),
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 2 AND 80),
  name_ar text NOT NULL CHECK (length(trim(name_ar)) BETWEEN 2 AND 80),
  description text NOT NULL DEFAULT '',
  description_ar text NOT NULL DEFAULT '',
  price_egp numeric(10, 2) NOT NULL CHECK (price_egp >= 0),
  currency text NOT NULL DEFAULT 'EGP' CHECK (currency IN ('EGP', 'USD')),
  billing_period_months integer NOT NULL DEFAULT 1 CHECK (billing_period_months BETWEEN 1 AND 24),
  max_loyalty_programs integer NOT NULL DEFAULT 1 CHECK (max_loyalty_programs BETWEEN 1 AND 100),
  max_branches integer NOT NULL DEFAULT 1 CHECK (max_branches BETWEEN 1 AND 500),
  features jsonb NOT NULL DEFAULT '[]'::jsonb,
  features_ar jsonb NOT NULL DEFAULT '[]'::jsonb,
  is_active boolean NOT NULL DEFAULT true,
  is_public boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_plans_updated_at ON public.plans;
CREATE TRIGGER trg_plans_updated_at
  BEFORE UPDATE ON public.plans
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

INSERT INTO public.plans (
  code,
  name,
  name_ar,
  description,
  description_ar,
  price_egp,
  currency,
  billing_period_months,
  max_loyalty_programs,
  max_branches,
  features,
  features_ar,
  is_active,
  is_public,
  sort_order
)
VALUES
  (
    'starter',
    'Starter',
    'الباقة الأساسية (Starter)',
    'Everything a single-brand business needs to launch digital loyalty cards via QR.',
    'كل ما يحتاجه نشاطك لإطلاق برنامج ولاء رقمي بالباركود وإدارة العملاء.',
    300.00,
    'EGP',
    1,
    1,
    1,
    '[
      "1 published or draft loyalty program",
      "Multiple individual customer memberships",
      "Custom loyalty card branding",
      "Visit-based loyalty system",
      "Program QR code & customer web card",
      "Customer management & basic analytics"
    ]'::jsonb,
    '[
      "برنامج ولاء واحد (بطاقة ولاء نشطة)",
      "عضويات فردية غير محدودة للعملاء",
      "تخصيص كامل لهوية وشعار وألوان البطاقة",
      "نظام أختام مبني على الزيارات",
      "رمز QR للبرنامج وبطاقة رقمية دائمة للعميل",
      "إدارة العملاء وتحليلات الأداء الأساسية"
    ]'::jsonb,
    true,
    true,
    1
  ),
  (
    'starter_trial',
    'Legacy Trial',
    'تجربة سابقة (مؤرشفة)',
    'Pre-upgrade legacy trial reference plan kept for non-destructive migration review.',
    'باقة تجريبية قديمة محفوظة لمراجعة ترحيل الحسابات السابقة.',
    0.00,
    'EGP',
    1,
    1,
    1,
    '["Pre-upgrade legacy account (requires migration review)"]'::jsonb,
    '["حساب سابق قيد المراجعة"]'::jsonb,
    false,
    false,
    99
  )
ON CONFLICT (code) DO UPDATE
  SET
    name = EXCLUDED.name,
    name_ar = EXCLUDED.name_ar,
    description = EXCLUDED.description,
    description_ar = EXCLUDED.description_ar,
    price_egp = EXCLUDED.price_egp,
    billing_period_months = EXCLUDED.billing_period_months,
    max_loyalty_programs = EXCLUDED.max_loyalty_programs,
    max_branches = EXCLUDED.max_branches,
    features = EXCLUDED.features,
    features_ar = EXCLUDED.features_ar,
    is_active = EXCLUDED.is_active,
    is_public = EXCLUDED.is_public,
    sort_order = EXCLUDED.sort_order;

CREATE TABLE IF NOT EXISTS public.platform_settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_platform_settings_updated_at ON public.platform_settings;
CREATE TRIGGER trg_platform_settings_updated_at
  BEFORE UPDATE ON public.platform_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

INSERT INTO public.platform_settings (key, value)
VALUES (
  'instapay_payment_config',
  jsonb_build_object(
    'payment_method', 'INSTAPAY',
    'transfer_type', 'MOBILE_NUMBER',
    'recipient_phone', '01122380962',
    'recipient_ipa', NULL,
    'ipa_enabled', false,
    'recipient_name', NULL,
    'enabled_payment_methods', jsonb_build_array('INSTAPAY'),
    'bank_name', 'InstaPay Egypt',
    'instructions_en', 'Open the InstaPay app, choose Send Money, and select Transfer to a Mobile Number linked to InstaPay. Enter 01122380962, verify the recipient name before transferring 300 EGP, then upload your transfer receipt screenshot.',
    'instructions_ar', 'افتح تطبيق إنستاباي، اختر إرسال نقود، ثم اختر التحويل إلى رقم موبايل مرتبط بإنستاباي. أدخل الرقم 01122380962، وتأكد من اسم المستلم الصحيح قبل تحويل مبلغ 300 جنيه، ثم ارفع صورة إيصال التحويل.'
  )
)
ON CONFLICT (key) DO NOTHING;

-- =============================================================================
-- 2. MERCHANT APPLICATIONS, PAYMENT REQUESTS, PAYMENTS & INVITATIONS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.merchant_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id uuid NOT NULL REFERENCES public.plans(id) ON DELETE RESTRICT,
  plan_code text NOT NULL,
  owner_name text NOT NULL CHECK (length(trim(owner_name)) BETWEEN 2 AND 120),
  business_name text NOT NULL CHECK (length(trim(business_name)) BETWEEN 2 AND 120),
  business_category text NOT NULL DEFAULT 'other' CHECK (business_category IN (
    'coffee_shop', 'restaurant', 'bakery', 'barbershop',
    'beauty_salon', 'car_wash', 'gym', 'retail_store', 'other'
  )),
  email text NOT NULL CHECK (length(trim(email)) BETWEEN 5 AND 160),
  phone_e164 text NOT NULL CHECK (length(trim(phone_e164)) BETWEEN 6 AND 24),
  phone_masked text NOT NULL,
  status text NOT NULL DEFAULT 'PENDING_PAYMENT' CHECK (status IN (
    'PENDING_PAYMENT',
    'PAYMENT_SUBMITTED',
    'CORRECTION_REQUIRED',
    'APPROVED',
    'REJECTED',
    'COMPLETED',
    'CANCELLED'
  )),
  access_token_digest text NOT NULL UNIQUE,
  provisioned_organization_id uuid REFERENCES public.organizations(id) ON DELETE SET NULL,
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  rejection_reason text,
  ip_hash text,
  user_agent_hash text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_merchant_applications_status_time
  ON public.merchant_applications (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_merchant_applications_email
  ON public.merchant_applications (lower(email), status);

DROP TRIGGER IF EXISTS trg_merchant_applications_updated_at ON public.merchant_applications;
CREATE TRIGGER trg_merchant_applications_updated_at
  BEFORE UPDATE ON public.merchant_applications
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.payment_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  purpose text NOT NULL CHECK (purpose IN ('INITIAL_SUBSCRIPTION', 'RENEWAL', 'PLAN_CHANGE')),
  application_id uuid REFERENCES public.merchant_applications(id) ON DELETE CASCADE,
  organization_id uuid REFERENCES public.organizations(id) ON DELETE CASCADE,
  subscription_id uuid REFERENCES public.subscriptions(id) ON DELETE CASCADE,
  plan_id uuid NOT NULL REFERENCES public.plans(id) ON DELETE RESTRICT,
  plan_code text NOT NULL,
  expected_amount numeric(10, 2) NOT NULL CHECK (expected_amount >= 0),
  currency text NOT NULL DEFAULT 'EGP' CHECK (currency IN ('EGP', 'USD')),
  payment_method text NOT NULL DEFAULT 'INSTAPAY' CHECK (payment_method IN ('INSTAPAY', 'MANUAL')),
  sender_name text NOT NULL CHECK (length(trim(sender_name)) BETWEEN 2 AND 120),
  transaction_reference text NOT NULL CHECK (length(trim(transaction_reference)) BETWEEN 3 AND 120),
  transaction_reference_normalized text NOT NULL CHECK (length(trim(transaction_reference_normalized)) BETWEEN 3 AND 120),
  transfer_date date NOT NULL,
  evidence_storage_path text NOT NULL CHECK (length(trim(evidence_storage_path)) BETWEEN 5 AND 400),
  evidence_mime_type text,
  status text NOT NULL DEFAULT 'SUBMITTED' CHECK (status IN (
    'SUBMITTED',
    'CORRECTION_REQUIRED',
    'APPROVED',
    'REJECTED'
  )),
  verified_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  verified_at timestamptz,
  rejection_reason text,
  correction_note text,
  submitted_by_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ip_hash text,
  user_agent_hash text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (
    (application_id IS NOT NULL AND organization_id IS NULL)
    OR (organization_id IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_payment_requests_status_time
  ON public.payment_requests (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payment_requests_app
  ON public.payment_requests (application_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payment_requests_org
  ON public.payment_requests (organization_id, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_requests_unique_active_ref
  ON public.payment_requests (payment_method, transaction_reference_normalized)
  WHERE status IN ('SUBMITTED', 'APPROVED');

DROP TRIGGER IF EXISTS trg_payment_requests_updated_at ON public.payment_requests;
CREATE TRIGGER trg_payment_requests_updated_at
  BEFORE UPDATE ON public.payment_requests
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_request_id uuid NOT NULL UNIQUE REFERENCES public.payment_requests(id) ON DELETE RESTRICT,
  application_id uuid REFERENCES public.merchant_applications(id) ON DELETE SET NULL,
  organization_id uuid REFERENCES public.organizations(id) ON DELETE SET NULL,
  subscription_id uuid REFERENCES public.subscriptions(id) ON DELETE SET NULL,
  plan_id uuid NOT NULL REFERENCES public.plans(id) ON DELETE RESTRICT,
  plan_code text NOT NULL,
  amount numeric(10, 2) NOT NULL CHECK (amount >= 0),
  currency text NOT NULL DEFAULT 'EGP' CHECK (currency IN ('EGP', 'USD')),
  payment_method text NOT NULL CHECK (payment_method IN ('INSTAPAY', 'MANUAL')),
  transaction_reference_normalized text NOT NULL,
  transfer_date date NOT NULL,
  paid_at timestamptz NOT NULL DEFAULT now(),
  verified_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (payment_method, transaction_reference_normalized)
);

CREATE INDEX IF NOT EXISTS idx_payments_org_time ON public.payments (organization_id, paid_at DESC);
CREATE INDEX IF NOT EXISTS idx_payments_paid_at ON public.payments (paid_at DESC);

CREATE OR REPLACE FUNCTION public.prevent_payment_tampering()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Table payments is immutable and cannot be deleted' USING ERRCODE = '42501';
  END IF;

  -- Allow linking organization_id & subscription_id exactly once when an approved applicant completes invitation
  IF OLD.amount IS DISTINCT FROM NEW.amount
     OR OLD.currency IS DISTINCT FROM NEW.currency
     OR OLD.payment_method IS DISTINCT FROM NEW.payment_method
     OR OLD.transaction_reference_normalized IS DISTINCT FROM NEW.transaction_reference_normalized
     OR OLD.payment_request_id IS DISTINCT FROM NEW.payment_request_id
     OR OLD.verified_by IS DISTINCT FROM NEW.verified_by
     OR (OLD.organization_id IS NOT NULL AND OLD.organization_id IS DISTINCT FROM NEW.organization_id)
     OR (OLD.subscription_id IS NOT NULL AND OLD.subscription_id IS DISTINCT FROM NEW.subscription_id) THEN
    RAISE EXCEPTION 'Confirmed payments cannot be altered' USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_payments_immutable ON public.payments;
CREATE TRIGGER trg_payments_immutable
  BEFORE UPDATE OR DELETE ON public.payments
  FOR EACH ROW EXECUTE FUNCTION public.prevent_payment_tampering();

CREATE TABLE IF NOT EXISTS public.merchant_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL UNIQUE REFERENCES public.merchant_applications(id) ON DELETE CASCADE,
  payment_id uuid NOT NULL UNIQUE REFERENCES public.payments(id) ON DELETE RESTRICT,
  plan_id uuid NOT NULL REFERENCES public.plans(id) ON DELETE RESTRICT,
  email text NOT NULL,
  token_digest text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'ACCEPTED', 'REVOKED', 'EXPIRED')),
  invited_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '7 days'),
  accepted_by_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  accepted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_merchant_invitations_email ON public.merchant_invitations (lower(email), status);

DROP TRIGGER IF EXISTS trg_merchant_invitations_updated_at ON public.merchant_invitations;
CREATE TRIGGER trg_merchant_invitations_updated_at
  BEFORE UPDATE ON public.merchant_invitations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- =============================================================================
-- 3. SUBSCRIPTIONS LIFECYCLE, HISTORY, NOTIFICATIONS & AUTOMATION WEBHOOKS
-- =============================================================================

ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS migration_review_status text NOT NULL DEFAULT 'NOT_REQUIRED';

ALTER TABLE public.organizations
  DROP CONSTRAINT IF EXISTS organizations_migration_review_status_check;

ALTER TABLE public.organizations
  ADD CONSTRAINT organizations_migration_review_status_check
  CHECK (migration_review_status IN ('NOT_REQUIRED', 'PENDING_REVIEW', 'REVIEWED'));

ALTER TABLE public.subscriptions
  DROP CONSTRAINT IF EXISTS subscriptions_status_check;

ALTER TABLE public.subscriptions
  ADD CONSTRAINT subscriptions_status_check
  CHECK (status IN ('PENDING_ACTIVATION', 'TRIAL', 'ACTIVE', 'EXPIRED', 'SUSPENDED', 'CANCELLED'));

ALTER TABLE public.subscriptions
  ADD COLUMN IF NOT EXISTS plan_id uuid REFERENCES public.plans(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS starts_at timestamptz,
  ADD COLUMN IF NOT EXISTS last_confirmed_payment_id uuid REFERENCES public.payments(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS cancelled_at timestamptz,
  ADD COLUMN IF NOT EXISTS suspended_at timestamptz,
  ADD COLUMN IF NOT EXISTS expired_at timestamptz,
  ADD COLUMN IF NOT EXISTS renewal_reminder_7d_sent_at timestamptz,
  ADD COLUMN IF NOT EXISTS renewal_reminder_3d_sent_at timestamptz,
  ADD COLUMN IF NOT EXISTS migration_review_status text NOT NULL DEFAULT 'NOT_REQUIRED',
  ADD COLUMN IF NOT EXISTS migration_review_note text,
  ADD COLUMN IF NOT EXISTS migration_reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS migration_reviewed_at timestamptz;

ALTER TABLE public.subscriptions
  DROP CONSTRAINT IF EXISTS subscriptions_migration_review_status_check;

ALTER TABLE public.subscriptions
  ADD CONSTRAINT subscriptions_migration_review_status_check
  CHECK (migration_review_status IN (
    'NOT_REQUIRED',
    'PENDING_REVIEW',
    'GRANDFATHERED',
    'CONVERTED_TO_PAID',
    'EXPIRED_UNPAID'
  ));

-- Backfill plan_id cleanly without modifying existing subscription statuses
UPDATE public.subscriptions s
SET plan_id = COALESCE(
  (SELECT p.id FROM public.plans p WHERE p.code = s.plan_code LIMIT 1),
  (SELECT p.id FROM public.plans p WHERE p.code = 'starter' LIMIT 1)
)
WHERE s.plan_id IS NULL;

-- Flag any pre-upgrade unpaid merchant accounts for non-destructive admin migration review
UPDATE public.organizations o
SET migration_review_status = 'PENDING_REVIEW'
WHERE o.migration_review_status = 'NOT_REQUIRED'
  AND NOT EXISTS (SELECT 1 FROM public.payments py WHERE py.organization_id = o.id)
  AND NOT EXISTS (SELECT 1 FROM public.merchant_applications ma WHERE ma.provisioned_organization_id = o.id);

UPDATE public.subscriptions s
SET migration_review_status = 'PENDING_REVIEW'
WHERE s.migration_review_status = 'NOT_REQUIRED'
  AND s.last_confirmed_payment_id IS NULL
  AND NOT EXISTS (SELECT 1 FROM public.payments py WHERE py.organization_id = s.organization_id)
  AND NOT EXISTS (SELECT 1 FROM public.merchant_applications ma WHERE ma.provisioned_organization_id = s.organization_id);

CREATE TABLE IF NOT EXISTS public.subscription_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subscription_id uuid NOT NULL REFERENCES public.subscriptions(id) ON DELETE CASCADE,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  plan_id uuid REFERENCES public.plans(id) ON DELETE SET NULL,
  plan_code text NOT NULL,
  event_type text NOT NULL CHECK (event_type IN (
    'ACTIVATED',
    'RENEWED',
    'EARLY_RENEWAL_EXTENDED',
    'EXPIRED',
    'SUSPENDED',
    'CANCELLED',
    'PLAN_CHANGED',
    'MIGRATION_REVIEWED'
  )),
  payment_id uuid REFERENCES public.payments(id) ON DELETE SET NULL,
  previous_status text,
  new_status text NOT NULL,
  period_starts_at timestamptz,
  period_ends_at timestamptz,
  actor_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_subscription_history_sub
  ON public.subscription_history (subscription_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_subscription_history_org
  ON public.subscription_history (organization_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid REFERENCES public.organizations(id) ON DELETE CASCADE,
  subscription_id uuid REFERENCES public.subscriptions(id) ON DELETE CASCADE,
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  channel text NOT NULL DEFAULT 'IN_APP' CHECK (channel IN ('IN_APP', 'WEBHOOK', 'EMAIL')),
  type text NOT NULL CHECK (type IN (
    'SUBSCRIPTION_EXPIRING_7D',
    'SUBSCRIPTION_EXPIRING_3D',
    'SUBSCRIPTION_EXPIRED',
    'PAYMENT_SUBMITTED',
    'PAYMENT_APPROVED',
    'PAYMENT_REJECTED',
    'PAYMENT_CORRECTION_REQUIRED'
  )),
  title text NOT NULL,
  body text NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notifications_org_time
  ON public.notifications (organization_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.webhook_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type text NOT NULL CHECK (event_type IN (
    'payment.submitted',
    'payment.approved',
    'payment.rejected',
    'merchant.invited',
    'merchant.activated',
    'subscription.expiring',
    'subscription.expired',
    'subscription.renewed'
  )),
  idempotency_key text NOT NULL UNIQUE,
  organization_id uuid REFERENCES public.organizations(id) ON DELETE SET NULL,
  application_id uuid REFERENCES public.merchant_applications(id) ON DELETE SET NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  delivery_status text NOT NULL DEFAULT 'PENDING' CHECK (delivery_status IN ('PENDING', 'SENT', 'FAILED', 'SKIPPED')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  response_status integer,
  last_error text,
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_webhook_events_status_time
  ON public.webhook_events (delivery_status, created_at DESC);

DROP TRIGGER IF EXISTS trg_webhook_events_updated_at ON public.webhook_events;
CREATE TRIGGER trg_webhook_events_updated_at
  BEFORE UPDATE ON public.webhook_events
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.webhook_inbound_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  delivery_key text NOT NULL UNIQUE,
  action text NOT NULL,
  actor_ip_hash text,
  status text NOT NULL DEFAULT 'PROCESSED',
  result jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- =============================================================================
-- 4. PRIVATE PAYMENT EVIDENCE STORAGE BUCKET
-- =============================================================================

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'storage' AND table_name = 'buckets') THEN
    INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    VALUES (
      'payment-evidence',
      'payment-evidence',
      false,
      5242880,
      ARRAY['image/png', 'image/jpeg', 'image/webp', 'application/pdf']
    )
    ON CONFLICT (id) DO UPDATE
      SET public = false,
          file_size_limit = 5242880,
          allowed_mime_types = ARRAY['image/png', 'image/jpeg', 'image/webp', 'application/pdf'];
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'storage' AND table_name = 'objects') THEN
    DROP POLICY IF EXISTS payment_evidence_admin_select ON storage.objects;
    CREATE POLICY payment_evidence_admin_select ON storage.objects
      FOR SELECT TO authenticated
      USING (
        bucket_id = 'payment-evidence'
        AND public.is_platform_admin()
      );
  END IF;
END $$;

-- =============================================================================
-- 5. RLS & PRIVILEGE HARDENING FOR ALL NEW TABLES
-- =============================================================================

ALTER TABLE public.plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.merchant_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.merchant_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.webhook_inbound_deliveries ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.plans FORCE ROW LEVEL SECURITY;
ALTER TABLE public.platform_settings FORCE ROW LEVEL SECURITY;
ALTER TABLE public.merchant_applications FORCE ROW LEVEL SECURITY;
ALTER TABLE public.payment_requests FORCE ROW LEVEL SECURITY;
ALTER TABLE public.payments FORCE ROW LEVEL SECURITY;
ALTER TABLE public.merchant_invitations FORCE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_history FORCE ROW LEVEL SECURITY;
ALTER TABLE public.notifications FORCE ROW LEVEL SECURITY;
ALTER TABLE public.webhook_events FORCE ROW LEVEL SECURITY;
ALTER TABLE public.webhook_inbound_deliveries FORCE ROW LEVEL SECURITY;

-- Plans: public active plans are intentionally readable; only Super Admin can manage plans
DROP POLICY IF EXISTS plans_select_public ON public.plans;
CREATE POLICY plans_select_public ON public.plans
  FOR SELECT USING ((is_active = true AND is_public = true) OR public.is_platform_admin());

DROP POLICY IF EXISTS plans_admin_all ON public.plans;
CREATE POLICY plans_admin_all ON public.plans
  FOR ALL USING (public.is_platform_admin()) WITH CHECK (public.is_platform_admin());

-- Platform settings: strictly Super Admin direct access
DROP POLICY IF EXISTS platform_settings_admin_all ON public.platform_settings;
CREATE POLICY platform_settings_admin_all ON public.platform_settings
  FOR ALL USING (public.is_platform_admin()) WITH CHECK (public.is_platform_admin());

-- Merchant applications: only Super Admin direct SELECT; public flows go via hashed-token server RPCs
DROP POLICY IF EXISTS merchant_applications_admin_select ON public.merchant_applications;
CREATE POLICY merchant_applications_admin_select ON public.merchant_applications
  FOR SELECT USING (public.is_platform_admin());

-- Payment requests: Super Admin views all; Merchant Owner can view ONLY their own org's renewal requests
DROP POLICY IF EXISTS payment_requests_select_owner_or_admin ON public.payment_requests;
CREATE POLICY payment_requests_select_owner_or_admin ON public.payment_requests
  FOR SELECT USING (
    public.is_platform_admin()
    OR (organization_id IS NOT NULL AND public.is_org_owner(organization_id))
  );

-- Payments: Super Admin views all; Merchant Owner can view ONLY their own org's confirmed payments
DROP POLICY IF EXISTS payments_select_owner_or_admin ON public.payments;
CREATE POLICY payments_select_owner_or_admin ON public.payments
  FOR SELECT USING (
    public.is_platform_admin()
    OR (organization_id IS NOT NULL AND public.is_org_owner(organization_id))
  );

-- Merchant invitations: Super Admin direct SELECT only
DROP POLICY IF EXISTS merchant_invitations_admin_select ON public.merchant_invitations;
CREATE POLICY merchant_invitations_admin_select ON public.merchant_invitations
  FOR SELECT USING (public.is_platform_admin());

-- Subscription history: Super Admin or owning Merchant Owner
DROP POLICY IF EXISTS subscription_history_select_owner_or_admin ON public.subscription_history;
CREATE POLICY subscription_history_select_owner_or_admin ON public.subscription_history
  FOR SELECT USING (public.is_platform_admin() OR public.is_org_owner(organization_id));

-- Notifications: Super Admin or owning Merchant Owner
DROP POLICY IF EXISTS notifications_select_owner_or_admin ON public.notifications;
CREATE POLICY notifications_select_owner_or_admin ON public.notifications
  FOR SELECT USING (
    public.is_platform_admin()
    OR (organization_id IS NOT NULL AND public.is_org_owner(organization_id))
  );

DROP POLICY IF EXISTS notifications_update_read_owner ON public.notifications;
CREATE POLICY notifications_update_read_owner ON public.notifications
  FOR UPDATE
  USING (organization_id IS NOT NULL AND public.is_org_owner(organization_id))
  WITH CHECK (organization_id IS NOT NULL AND public.is_org_owner(organization_id));

-- Webhooks: Super Admin read-only visibility
DROP POLICY IF EXISTS webhook_events_admin_select ON public.webhook_events;
CREATE POLICY webhook_events_admin_select ON public.webhook_events
  FOR SELECT USING (public.is_platform_admin());

DROP POLICY IF EXISTS webhook_inbound_admin_select ON public.webhook_inbound_deliveries;
CREATE POLICY webhook_inbound_admin_select ON public.webhook_inbound_deliveries
  FOR SELECT USING (public.is_platform_admin());

-- Also ensure Super Admin can inspect organizations & loyalty_programs summaries where needed cleanly via RLS/RPCs
REVOKE INSERT, UPDATE, DELETE ON public.merchant_applications FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.payment_requests FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.payments FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.merchant_invitations FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.subscription_history FROM anon, authenticated;
REVOKE INSERT, DELETE ON public.notifications FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.webhook_events FROM anon, authenticated;
REVOKE ALL ON public.webhook_inbound_deliveries FROM anon, authenticated;

-- =============================================================================
-- 6. DATABASE ENFORCEMENT: SUBSCRIPTION STATE, PROGRAM LIMITS & LOCKED ORG CREATION
-- =============================================================================

CREATE OR REPLACE FUNCTION public.is_subscription_operational(p_org_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.organizations o
    JOIN public.subscriptions s ON s.organization_id = o.id
    WHERE o.id = p_org_id
      AND o.status = 'ACTIVE'
      AND o.deleted_at IS NULL
      AND (
        (s.status = 'ACTIVE' AND (s.current_period_ends_at IS NULL OR s.current_period_ends_at > now()))
        OR (s.status = 'TRIAL' AND s.trial_ends_at > now())
      )
  );
$$;

-- Trigger enforcing subscription operational state + plan max_loyalty_programs under row lock (concurrency-safe!)
CREATE OR REPLACE FUNCTION public.enforce_loyalty_program_plan_limits()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_max_programs integer := 1;
  v_active_count integer := 0;
  v_needs_limit_check boolean := false;
BEGIN
  IF NEW.deleted_at IS NOT NULL OR NEW.status = 'ARCHIVED' THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    v_needs_limit_check := true;
  ELSIF OLD.deleted_at IS NOT NULL OR OLD.status = 'ARCHIVED' THEN
    v_needs_limit_check := true;
  END IF;

  IF NOT v_needs_limit_check THEN
    RETURN NEW;
  END IF;

  -- Serialize concurrent program creation requests for the same organization
  PERFORM 1 FROM public.organizations WHERE id = NEW.organization_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ORGANIZATION_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  IF NOT public.is_subscription_operational(NEW.organization_id) THEN
    RAISE EXCEPTION 'SUBSCRIPTION_INACTIVE' USING ERRCODE = 'P0001';
  END IF;

  SELECT COALESCE(p.max_loyalty_programs, 1)
  INTO v_max_programs
  FROM public.subscriptions s
  LEFT JOIN public.plans p
    ON p.id = s.plan_id OR p.code = s.plan_code
  WHERE s.organization_id = NEW.organization_id
  LIMIT 1;

  v_max_programs := COALESCE(v_max_programs, 1);

  SELECT count(*)::integer
  INTO v_active_count
  FROM public.loyalty_programs lp
  WHERE lp.organization_id = NEW.organization_id
    AND lp.deleted_at IS NULL
    AND lp.status <> 'ARCHIVED'
    AND lp.id <> NEW.id;

  IF v_active_count >= v_max_programs THEN
    RAISE EXCEPTION 'PROGRAM_LIMIT_REACHED:%', v_max_programs USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_loyalty_program_plan_limits ON public.loyalty_programs;
CREATE TRIGGER trg_enforce_loyalty_program_plan_limits
  BEFORE INSERT OR UPDATE ON public.loyalty_programs
  FOR EACH ROW EXECUTE FUNCTION public.enforce_loyalty_program_plan_limits();

-- Lock down unrestricted public/self-serve merchant creation!
-- Only Platform Admin or explicit transaction-scoped invitation provisioning can create organizations.
CREATE OR REPLACE FUNCTION public.create_merchant_organization(
  p_name text,
  p_slug text,
  p_category text,
  p_address text DEFAULT NULL,
  p_phone_e164 text DEFAULT NULL,
  p_preferred_language text DEFAULT 'en',
  p_logo_url text DEFAULT NULL,
  p_logo_storage_path text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_org_id uuid;
  v_branch_id uuid;
  v_clean_slug text;
  v_candidate_slug text;
  v_suffix integer := 0;
  v_starter_plan_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = '28000';
  END IF;

  IF NOT public.is_platform_admin() AND current_setting('app.allow_provision_org', true) IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'PAYMENT_APPROVAL_REQUIRED' USING ERRCODE = '42501';
  END IF;

  v_clean_slug := lower(regexp_replace(trim(COALESCE(p_slug, '')), '[^a-z0-9]+', '-', 'g'));
  v_clean_slug := trim(both '-' FROM v_clean_slug);
  IF length(v_clean_slug) < 2 THEN
    v_clean_slug := 'shop-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 6);
  END IF;

  v_candidate_slug := v_clean_slug;
  WHILE EXISTS (SELECT 1 FROM public.organizations WHERE slug = v_candidate_slug) LOOP
    v_suffix := v_suffix + 1;
    v_candidate_slug := v_clean_slug || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 4);
    IF v_suffix > 10 THEN
      RAISE EXCEPTION 'SLUG_GENERATION_FAILED';
    END IF;
  END LOOP;

  SELECT id INTO v_starter_plan_id FROM public.plans WHERE code = 'starter' LIMIT 1;

  INSERT INTO public.organizations (
    name, slug, category, address, phone_e164, preferred_language, logo_url, logo_storage_path, migration_review_status
  )
  VALUES (
    trim(p_name),
    v_candidate_slug,
    p_category,
    NULLIF(trim(COALESCE(p_address, '')), ''),
    NULLIF(trim(COALESCE(p_phone_e164, '')), ''),
    CASE WHEN p_preferred_language IN ('en', 'ar') THEN p_preferred_language ELSE 'en' END,
    NULLIF(trim(COALESCE(p_logo_url, '')), ''),
    NULLIF(trim(COALESCE(p_logo_storage_path, '')), ''),
    'NOT_REQUIRED'
  )
  RETURNING id INTO v_org_id;

  INSERT INTO public.branches (organization_id, name, address, phone_e164, is_default)
  VALUES (
    v_org_id,
    'Main Branch',
    NULLIF(trim(COALESCE(p_address, '')), ''),
    NULLIF(trim(COALESCE(p_phone_e164, '')), ''),
    true
  )
  RETURNING id INTO v_branch_id;

  INSERT INTO public.organization_memberships (organization_id, user_id, role, default_branch_id, status)
  VALUES (v_org_id, v_uid, 'OWNER', v_branch_id, 'ACTIVE');

  INSERT INTO public.subscriptions (organization_id, plan_id, plan_code, status, starts_at, current_period_starts_at)
  VALUES (v_org_id, v_starter_plan_id, 'starter', 'PENDING_ACTIVATION', NULL, NULL);

  INSERT INTO public.audit_logs (organization_id, actor_user_id, actor_role, action, target_type, target_id, metadata)
  VALUES (
    v_org_id,
    v_uid,
    CASE WHEN public.is_platform_admin() THEN 'PLATFORM_ADMIN' ELSE 'OWNER' END,
    'ORGANIZATION_CREATED',
    'organization',
    v_org_id,
    jsonb_build_object('category', p_category, 'slug', v_candidate_slug)
  );

  RETURN jsonb_build_object(
    'organization_id', v_org_id,
    'branch_id', v_branch_id,
    'slug', v_candidate_slug
  );
END;
$$;

-- Updated reward redemption: strictly checks subscription status upon expiration!
CREATE OR REPLACE FUNCTION public.redeem_loyalty_reward(
  p_reward_id uuid,
  p_branch_id uuid DEFAULT NULL,
  p_idempotency_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_reward public.rewards%ROWTYPE;
  v_account public.loyalty_accounts%ROWTYPE;
  v_prog public.loyalty_programs%ROWTYPE;
  v_member public.organization_memberships%ROWTYPE;
  v_existing_event public.loyalty_events%ROWTYPE;
  v_card_id uuid;
  v_branch_id uuid;
  v_event_id uuid;
  v_deduct integer := 0;
  v_new_balance integer;
  v_next_version_id uuid;
  v_result jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = '28000';
  END IF;

  IF p_idempotency_key IS NULL OR length(trim(p_idempotency_key)) < 8 THEN
    RAISE EXCEPTION 'IDEMPOTENCY_KEY_REQUIRED' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_reward
  FROM public.rewards
  WHERE id = p_reward_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'REWARD_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_member
  FROM public.organization_memberships
  WHERE organization_id = v_reward.organization_id
    AND user_id = v_uid
    AND status = 'ACTIVE';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'FORBIDDEN_TENANT_ACCESS' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_account
  FROM public.loyalty_accounts
  WHERE id = v_reward.loyalty_account_id
    AND organization_id = v_reward.organization_id
  FOR UPDATE;

  SELECT * INTO v_existing_event
  FROM public.loyalty_events
  WHERE organization_id = v_reward.organization_id
    AND idempotency_key = p_idempotency_key;

  IF FOUND THEN
    RETURN v_existing_event.result_payload || jsonb_build_object('idempotent_replay', true);
  END IF;

  IF NOT public.is_subscription_operational(v_reward.organization_id) THEN
    RAISE EXCEPTION 'SUBSCRIPTION_INACTIVE' USING ERRCODE = 'P0001';
  END IF;

  IF v_reward.status = 'REDEEMED' THEN
    RAISE EXCEPTION 'REWARD_ALREADY_REDEEMED' USING ERRCODE = 'P0001';
  END IF;

  IF v_reward.status <> 'AVAILABLE' THEN
    RAISE EXCEPTION 'REWARD_NOT_AVAILABLE' USING ERRCODE = 'P0001';
  END IF;

  IF v_reward.expires_at IS NOT NULL AND v_reward.expires_at <= now() THEN
    UPDATE public.rewards SET status = 'EXPIRED' WHERE id = v_reward.id;
    RAISE EXCEPTION 'REWARD_EXPIRED' USING ERRCODE = 'P0001';
  END IF;

  v_deduct := GREATEST(COALESCE(v_reward.stamps_cost, 0), 0);
  IF v_deduct > 0 AND v_account.current_stamps < v_deduct THEN
    RAISE EXCEPTION 'INSUFFICIENT_STAMPS_FOR_REWARD' USING ERRCODE = 'P0001';
  END IF;

  IF p_branch_id IS NOT NULL THEN
    SELECT id INTO v_branch_id
    FROM public.branches
    WHERE id = p_branch_id AND organization_id = v_reward.organization_id AND is_active = true;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'INVALID_BRANCH' USING ERRCODE = '22023';
    END IF;
  ELSE
    v_branch_id := COALESCE(
      v_member.default_branch_id,
      (SELECT id FROM public.branches WHERE organization_id = v_reward.organization_id AND is_default = true LIMIT 1)
    );
  END IF;

  SELECT id INTO v_card_id
  FROM public.digital_cards
  WHERE loyalty_account_id = v_account.id
    AND organization_id = v_account.organization_id
    AND status = 'ACTIVE'
  ORDER BY created_at DESC
  LIMIT 1;

  SELECT * INTO v_prog
  FROM public.loyalty_programs
  WHERE id = v_account.program_id AND organization_id = v_account.organization_id;

  v_new_balance := v_account.current_stamps - v_deduct;
  v_next_version_id := CASE
    WHEN v_new_balance = 0 AND v_prog.active_version_id IS NOT NULL THEN v_prog.active_version_id
    ELSE v_account.program_version_id
  END;

  v_event_id := gen_random_uuid();
  v_result := jsonb_build_object(
    'event_id', v_event_id,
    'reward_id', v_reward.id,
    'loyalty_account_id', v_account.id,
    'digital_card_id', v_card_id,
    'reward_title', v_reward.reward_title,
    'status', 'REDEEMED',
    'stamps_deducted', v_deduct,
    'current_stamps', v_new_balance,
    'total_visits', v_account.total_visits,
    'idempotent_replay', false
  );

  INSERT INTO public.loyalty_events (
    id,
    organization_id,
    loyalty_account_id,
    program_version_id,
    branch_id,
    actor_user_id,
    event_type,
    idempotency_key,
    request_payload,
    result_payload
  )
  VALUES (
    v_event_id,
    v_reward.organization_id,
    v_account.id,
    v_reward.program_version_id,
    v_branch_id,
    v_uid,
    'REWARD_REDEEMED',
    p_idempotency_key,
    jsonb_build_object('reward_id', v_reward.id, 'stamps_deducted', v_deduct),
    v_result
  );

  UPDATE public.loyalty_accounts
  SET
    current_stamps = v_new_balance,
    program_version_id = v_next_version_id
  WHERE id = v_account.id;

  UPDATE public.rewards
  SET
    status = 'REDEEMED',
    redeemed_at = now(),
    redeemed_by_user_id = v_uid,
    redeemed_branch_id = v_branch_id,
    redeemed_by_event_id = v_event_id
  WHERE id = v_reward.id;

  INSERT INTO public.loyalty_ledger (
    organization_id,
    loyalty_account_id,
    event_id,
    branch_id,
    actor_user_id,
    entry_type,
    stamps_delta,
    balance_after,
    metadata
  )
  VALUES (
    v_reward.organization_id,
    v_account.id,
    v_event_id,
    v_branch_id,
    v_uid,
    'REWARD_REDEEMED',
    -v_deduct,
    v_new_balance,
    jsonb_build_object('reward_id', v_reward.id, 'reward_title', v_reward.reward_title)
  );

  RETURN v_result;
END;
$$;

-- Update Public Join, Enrollment & Recovery lookups to accept BOTH public_slug AND public_program_id (UUID)
CREATE OR REPLACE FUNCTION public.get_public_join_program(p_slug text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_result jsonb;
  v_key text := lower(trim(COALESCE(p_slug, '')));
BEGIN
  SELECT jsonb_build_object(
    'program_id', lp.id,
    'organization_id', o.id,
    'slug', jl.slug,
    'program_status', lp.status,
    'organization_status', o.status,
    'enrollment_open', (
      jl.is_active = true
      AND lp.status = 'PUBLISHED'
      AND lp.deleted_at IS NULL
      AND o.status = 'ACTIVE'
      AND o.deleted_at IS NULL
      AND public.is_subscription_operational(o.id)
    ),
    'organization', jsonb_build_object(
      'name', o.name,
      'category', o.category,
      'logo_url', o.logo_url,
      'address', o.address,
      'phone_e164', o.phone_e164,
      'preferred_language', o.preferred_language
    ),
    'version', jsonb_build_object(
      'id', pv.id,
      'version_number', pv.version_number,
      'program_name', pv.program_name,
      'offer_title', pv.offer_title,
      'reward_title', pv.reward_title,
      'reward_description', pv.reward_description,
      'required_stamps', pv.required_stamps,
      'stamps_per_visit', pv.stamps_per_visit,
      'minimum_purchase_amount', pv.minimum_purchase_amount,
      'terms_and_conditions', pv.terms_and_conditions,
      'reward_expiration_days', pv.reward_expiration_days,
      'welcome_stamp', pv.welcome_stamp,
      'design_config', pv.design_config
    )
  ) INTO v_result
  FROM public.join_links jl
  JOIN public.loyalty_programs lp ON lp.id = jl.program_id AND lp.organization_id = jl.organization_id
  JOIN public.program_versions pv ON pv.id = lp.active_version_id AND pv.organization_id = lp.organization_id
  JOIN public.organizations o ON o.id = lp.organization_id
  WHERE lp.deleted_at IS NULL
    AND o.deleted_at IS NULL
    AND (
      jl.slug = v_key
      OR (
        v_key ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        AND lp.id::text = v_key
      )
    )
  LIMIT 1;

  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.enroll_customer_with_card(
  p_slug text,
  p_first_name text,
  p_last_name text,
  p_phone_e164 text,
  p_phone_masked text,
  p_privacy_consent boolean,
  p_marketing_consent boolean,
  p_access_token_digest text,
  p_scan_token_digest text,
  p_card_code text,
  p_idempotency_key text,
  p_ip_hash text DEFAULT NULL,
  p_ua_hash text DEFAULT NULL,
  p_pin_hash text DEFAULT NULL,
  p_recovery_code_digest text DEFAULT NULL,
  p_session_token_digest text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_key text := lower(trim(COALESCE(p_slug, '')));
  v_jl public.join_links%ROWTYPE;
  v_prog public.loyalty_programs%ROWTYPE;
  v_ver public.program_versions%ROWTYPE;
  v_existing_customer_id uuid;
  v_customer_id uuid;
  v_account_id uuid;
  v_card_id uuid;
  v_event_id uuid;
  v_initial_stamps integer;
BEGIN
  IF p_privacy_consent IS NOT TRUE THEN
    RAISE EXCEPTION 'PRIVACY_CONSENT_REQUIRED' USING ERRCODE = '22023';
  END IF;

  SELECT jl.* INTO v_jl
  FROM public.join_links jl
  WHERE jl.is_active = true
    AND (
      jl.slug = v_key
      OR (
        v_key ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        AND jl.program_id::text = v_key
      )
    )
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'JOIN_LINK_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_prog
  FROM public.loyalty_programs
  WHERE id = v_jl.program_id
    AND organization_id = v_jl.organization_id
    AND status = 'PUBLISHED'
    AND deleted_at IS NULL
  FOR SHARE;

  IF NOT FOUND OR v_prog.active_version_id IS NULL THEN
    RAISE EXCEPTION 'PROGRAM_UNAVAILABLE' USING ERRCODE = 'P0001';
  END IF;

  IF NOT public.is_subscription_operational(v_prog.organization_id) THEN
    RAISE EXCEPTION 'SUBSCRIPTION_INACTIVE' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_ver
  FROM public.program_versions
  WHERE id = v_prog.active_version_id AND organization_id = v_prog.organization_id;

  SELECT id INTO v_existing_customer_id
  FROM public.customers
  WHERE organization_id = v_prog.organization_id
    AND phone_e164 = p_phone_e164
    AND status = 'ACTIVE'
    AND deleted_at IS NULL
  LIMIT 1;

  IF v_existing_customer_id IS NOT NULL THEN
    SELECT id INTO v_account_id
    FROM public.loyalty_accounts
    WHERE organization_id = v_prog.organization_id
      AND customer_id = v_existing_customer_id
      AND program_id = v_prog.id;

    IF v_account_id IS NOT NULL THEN
      RETURN jsonb_build_object(
        'outcome', 'VERIFICATION_REQUIRED',
        'program_id', v_prog.id,
        'message', 'An active membership already exists for this phone number. Use your recovery PIN or staff recovery code to open your card.'
      );
    END IF;
  END IF;

  IF v_existing_customer_id IS NULL THEN
    INSERT INTO public.customers (
      organization_id, first_name, last_name, phone_e164, phone_masked,
      phone_verified, privacy_consent_at, marketing_consent
    )
    VALUES (
      v_prog.organization_id,
      trim(p_first_name),
      NULLIF(trim(COALESCE(p_last_name, '')), ''),
      p_phone_e164,
      p_phone_masked,
      false,
      now(),
      COALESCE(p_marketing_consent, false)
    )
    RETURNING id INTO v_customer_id;
  ELSE
    v_customer_id := v_existing_customer_id;
  END IF;

  INSERT INTO public.consent_records (organization_id, customer_id, consent_type, granted, ip_hash, user_agent_hash)
  VALUES
    (v_prog.organization_id, v_customer_id, 'PRIVACY', true, p_ip_hash, p_ua_hash),
    (v_prog.organization_id, v_customer_id, 'MARKETING', COALESCE(p_marketing_consent, false), p_ip_hash, p_ua_hash);

  v_initial_stamps := CASE WHEN v_ver.welcome_stamp THEN 1 ELSE 0 END;

  INSERT INTO public.loyalty_accounts (
    organization_id, customer_id, program_id, program_version_id,
    current_stamps, lifetime_stamps, total_visits
  )
  VALUES (
    v_prog.organization_id, v_customer_id, v_prog.id, v_ver.id,
    v_initial_stamps, v_initial_stamps, 0
  )
  RETURNING id INTO v_account_id;

  INSERT INTO public.digital_cards (
    organization_id, loyalty_account_id, channel, access_token_digest, scan_token_digest, card_code, token_version, status
  )
  VALUES (
    v_prog.organization_id, v_account_id, 'WEB', p_access_token_digest, p_scan_token_digest, p_card_code, 1, 'ACTIVE'
  )
  RETURNING id INTO v_card_id;

  INSERT INTO public.digital_card_access_tokens (
    organization_id, digital_card_id, loyalty_account_id, token_digest, label, status
  )
  VALUES (
    v_prog.organization_id, v_card_id, v_account_id, p_access_token_digest, 'primary', 'ACTIVE'
  );

  IF p_pin_hash IS NOT NULL OR p_recovery_code_digest IS NOT NULL THEN
    INSERT INTO public.customer_recovery_credentials (
      customer_id, organization_id, pin_hash, recovery_code_digest
    )
    VALUES (
      v_customer_id, v_prog.organization_id, p_pin_hash, p_recovery_code_digest
    )
    ON CONFLICT (customer_id) DO UPDATE
      SET pin_hash = COALESCE(EXCLUDED.pin_hash, customer_recovery_credentials.pin_hash),
          recovery_code_digest = COALESCE(EXCLUDED.recovery_code_digest, customer_recovery_credentials.recovery_code_digest),
          updated_at = now();
  END IF;

  IF p_session_token_digest IS NOT NULL THEN
    INSERT INTO public.customer_sessions (
      organization_id, customer_id, loyalty_account_id, digital_card_id,
      program_id, session_token_digest, token_version, ip_hash, user_agent_hash
    )
    VALUES (
      v_prog.organization_id, v_customer_id, v_account_id, v_card_id,
      v_prog.id, p_session_token_digest, 1, p_ip_hash, p_ua_hash
    )
    ON CONFLICT (session_token_digest) DO NOTHING;
  END IF;

  v_event_id := gen_random_uuid();
  INSERT INTO public.loyalty_events (
    id, organization_id, loyalty_account_id, program_version_id, event_type,
    idempotency_key, request_payload, result_payload
  )
  VALUES (
    v_event_id,
    v_prog.organization_id,
    v_account_id,
    v_ver.id,
    'ENROLL',
    p_idempotency_key,
    jsonb_build_object('slug', v_jl.slug),
    jsonb_build_object('loyalty_account_id', v_account_id, 'welcome_stamps', v_initial_stamps, 'card_code', p_card_code)
  );

  IF v_initial_stamps > 0 THEN
    INSERT INTO public.loyalty_ledger (
      organization_id, loyalty_account_id, event_id, entry_type, stamps_delta, balance_after, metadata
    )
    VALUES (
      v_prog.organization_id, v_account_id, v_event_id, 'WELCOME_BONUS', v_initial_stamps, v_initial_stamps,
      jsonb_build_object('source', 'enrollment')
    );
  END IF;

  UPDATE public.join_links SET scan_count = scan_count + 1 WHERE id = v_jl.id;

  RETURN jsonb_build_object(
    'outcome', 'ENROLLED',
    'organization_id', v_prog.organization_id,
    'program_id', v_prog.id,
    'customer_id', v_customer_id,
    'loyalty_account_id', v_account_id,
    'digital_card_id', v_card_id,
    'card_code', p_card_code,
    'current_stamps', v_initial_stamps,
    'required_stamps', v_ver.required_stamps
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.lookup_customer_recovery_record(
  p_slug text,
  p_phone_e164 text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_key text := lower(trim(COALESCE(p_slug, '')));
  v_jl public.join_links%ROWTYPE;
  v_prog public.loyalty_programs%ROWTYPE;
  v_cust public.customers%ROWTYPE;
  v_account public.loyalty_accounts%ROWTYPE;
  v_card public.digital_cards%ROWTYPE;
  v_cred public.customer_recovery_credentials%ROWTYPE;
BEGIN
  SELECT jl.* INTO v_jl
  FROM public.join_links jl
  WHERE jl.is_active = true
    AND (
      jl.slug = v_key
      OR (
        v_key ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        AND jl.program_id::text = v_key
      )
    );

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT * INTO v_prog
  FROM public.loyalty_programs
  WHERE id = v_jl.program_id
    AND organization_id = v_jl.organization_id
    AND status IN ('PUBLISHED', 'PAUSED')
    AND deleted_at IS NULL;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT * INTO v_cust
  FROM public.customers
  WHERE organization_id = v_prog.organization_id
    AND phone_e164 = p_phone_e164
    AND status = 'ACTIVE'
    AND deleted_at IS NULL
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT * INTO v_account
  FROM public.loyalty_accounts
  WHERE organization_id = v_prog.organization_id
    AND customer_id = v_cust.id
    AND program_id = v_prog.id
    AND status = 'ACTIVE'
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT * INTO v_card
  FROM public.digital_cards
  WHERE loyalty_account_id = v_account.id
    AND organization_id = v_account.organization_id
    AND channel = 'WEB'
    AND status = 'ACTIVE'
  ORDER BY created_at DESC
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT * INTO v_cred
  FROM public.customer_recovery_credentials
  WHERE customer_id = v_cust.id AND organization_id = v_cust.organization_id;

  RETURN jsonb_build_object(
    'customer_id', v_cust.id,
    'organization_id', v_prog.organization_id,
    'program_id', v_prog.id,
    'loyalty_account_id', v_account.id,
    'digital_card_id', v_card.id,
    'card_code', v_card.card_code,
    'token_version', v_card.token_version,
    'pin_hash', v_cred.pin_hash,
    'recovery_code_digest', v_cred.recovery_code_digest,
    'failed_attempts', COALESCE(v_cred.failed_attempts, 0),
    'locked_until', v_cred.locked_until
  );
END;
$$;

-- =============================================================================
-- 7. BILLING, PUBLIC CONFIG, APPLICATION & INVITATION RPCS
-- =============================================================================

CREATE OR REPLACE FUNCTION public.get_public_billing_instructions()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(
    (SELECT value FROM public.platform_settings WHERE key = 'instapay_payment_config'),
    jsonb_build_object(
      'payment_method', 'INSTAPAY',
      'transfer_type', 'MOBILE_NUMBER',
      'recipient_phone', '01122380962',
      'recipient_ipa', NULL,
      'ipa_enabled', false,
      'recipient_name', NULL,
      'enabled_payment_methods', jsonb_build_array('INSTAPAY'),
      'bank_name', 'InstaPay Egypt',
      'instructions_en', 'Open the InstaPay app, choose Send Money, and select Transfer to a Mobile Number linked to InstaPay. Enter 01122380962, verify the recipient name before transferring 300 EGP, then upload your transfer receipt screenshot.',
      'instructions_ar', 'افتح تطبيق إنستاباي، اختر إرسال نقود، ثم اختر التحويل إلى رقم موبايل مرتبط بإنستاباي. أدخل الرقم 01122380962، وتأكد من اسم المستلم الصحيح قبل تحويل مبلغ 300 جنيه، ثم ارفع صورة إيصال التحويل.'
    )
  );
$$;

-- Server-only RPC: submit pre-registration merchant application (no auth required, rate-limited at API)
CREATE OR REPLACE FUNCTION public.submit_merchant_application(
  p_plan_code text,
  p_owner_name text,
  p_business_name text,
  p_business_category text,
  p_email text,
  p_phone_e164 text,
  p_phone_masked text,
  p_access_token_digest text,
  p_ip_hash text DEFAULT NULL,
  p_ua_hash text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_plan public.plans%ROWTYPE;
  v_clean_email text := lower(trim(COALESCE(p_email, '')));
  v_app public.merchant_applications%ROWTYPE;
BEGIN
  SELECT * INTO v_plan
  FROM public.plans
  WHERE code = lower(trim(COALESCE(p_plan_code, 'starter')))
    AND is_active = true
    AND is_public = true
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PLAN_NOT_AVAILABLE' USING ERRCODE = 'P0002';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.profiles pr
    JOIN public.organization_memberships om ON om.user_id = pr.user_id AND om.status = 'ACTIVE'
    WHERE lower(pr.email) = v_clean_email
  ) THEN
    RAISE EXCEPTION 'EMAIL_ALREADY_HAS_MERCHANT' USING ERRCODE = '23505';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.merchant_applications ma
    WHERE lower(ma.email) = v_clean_email
      AND ma.status IN ('PENDING_PAYMENT', 'PAYMENT_SUBMITTED', 'CORRECTION_REQUIRED', 'APPROVED')
  ) THEN
    RAISE EXCEPTION 'ACTIVE_APPLICATION_EXISTS' USING ERRCODE = '23505';
  END IF;

  INSERT INTO public.merchant_applications (
    plan_id,
    plan_code,
    owner_name,
    business_name,
    business_category,
    email,
    phone_e164,
    phone_masked,
    status,
    access_token_digest,
    ip_hash,
    user_agent_hash
  )
  VALUES (
    v_plan.id,
    v_plan.code,
    trim(p_owner_name),
    trim(p_business_name),
    p_business_category,
    v_clean_email,
    p_phone_e164,
    p_phone_masked,
    'PENDING_PAYMENT',
    p_access_token_digest,
    p_ip_hash,
    p_ua_hash
  )
  RETURNING * INTO v_app;

  RETURN jsonb_build_object(
    'application_id', v_app.id,
    'status', v_app.status,
    'plan_id', v_plan.id,
    'plan_code', v_plan.code,
    'plan_name', v_plan.name,
    'expected_amount', v_plan.price_egp,
    'currency', v_plan.currency,
    'billing_period_months', v_plan.billing_period_months,
    'created_at', v_app.created_at
  );
END;
$$;

-- Server-only RPC: get applicant application & latest payment request via access digest (prevents IDOR)
CREATE OR REPLACE FUNCTION public.get_merchant_application_by_access_digest(
  p_application_id uuid,
  p_access_token_digest text
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_payload jsonb;
BEGIN
  SELECT jsonb_build_object(
    'application', jsonb_build_object(
      'id', ma.id,
      'owner_name', ma.owner_name,
      'business_name', ma.business_name,
      'business_category', ma.business_category,
      'email', ma.email,
      'phone_masked', ma.phone_masked,
      'status', ma.status,
      'rejection_reason', ma.rejection_reason,
      'created_at', ma.created_at
    ),
    'plan', jsonb_build_object(
      'id', p.id,
      'code', p.code,
      'name', p.name,
      'name_ar', p.name_ar,
      'price_egp', p.price_egp,
      'currency', p.currency,
      'billing_period_months', p.billing_period_months,
      'max_loyalty_programs', p.max_loyalty_programs
    ),
    'latest_payment_request', (
      SELECT jsonb_build_object(
        'id', pr.id,
        'status', pr.status,
        'expected_amount', pr.expected_amount,
        'currency', pr.currency,
        'sender_name', pr.sender_name,
        'transaction_reference', pr.transaction_reference,
        'transfer_date', pr.transfer_date,
        'rejection_reason', pr.rejection_reason,
        'correction_note', pr.correction_note,
        'created_at', pr.created_at
      )
      FROM public.payment_requests pr
      WHERE pr.application_id = ma.id
      ORDER BY pr.created_at DESC
      LIMIT 1
    ),
    'instapay_config', public.get_public_billing_instructions()
  ) INTO v_payload
  FROM public.merchant_applications ma
  JOIN public.plans p ON p.id = ma.plan_id
  WHERE ma.id = p_application_id
    AND ma.access_token_digest = p_access_token_digest;

  RETURN v_payload;
END;
$$;

-- Server-only RPC: submit initial InstaPay payment evidence for an application
CREATE OR REPLACE FUNCTION public.submit_application_payment_evidence(
  p_application_id uuid,
  p_access_token_digest text,
  p_sender_name text,
  p_transaction_reference text,
  p_transfer_date date,
  p_evidence_storage_path text,
  p_evidence_mime_type text DEFAULT NULL,
  p_ip_hash text DEFAULT NULL,
  p_ua_hash text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_app public.merchant_applications%ROWTYPE;
  v_plan public.plans%ROWTYPE;
  v_norm_ref text;
  v_pr public.payment_requests%ROWTYPE;
BEGIN
  SELECT * INTO v_app
  FROM public.merchant_applications
  WHERE id = p_application_id
    AND access_token_digest = p_access_token_digest
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'APPLICATION_NOT_FOUND_OR_UNAUTHORIZED' USING ERRCODE = '42501';
  END IF;

  IF v_app.status NOT IN ('PENDING_PAYMENT', 'CORRECTION_REQUIRED', 'PAYMENT_SUBMITTED') THEN
    RAISE EXCEPTION 'APPLICATION_PAYMENT_CLOSED' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_plan FROM public.plans WHERE id = v_app.plan_id;
  v_norm_ref := upper(regexp_replace(trim(COALESCE(p_transaction_reference, '')), '[^A-Za-z0-9]+', '', 'g'));
  IF length(v_norm_ref) < 3 THEN
    RAISE EXCEPTION 'INVALID_TRANSACTION_REFERENCE' USING ERRCODE = '22023';
  END IF;

  -- Prevent duplicate bank reference reuse across confirmed payments or active requests
  IF EXISTS (
    SELECT 1 FROM public.payments
    WHERE payment_method = 'INSTAPAY' AND transaction_reference_normalized = v_norm_ref
  ) THEN
    RAISE EXCEPTION 'DUPLICATE_TRANSACTION_REFERENCE' USING ERRCODE = '23505';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.payment_requests
    WHERE payment_method = 'INSTAPAY'
      AND transaction_reference_normalized = v_norm_ref
      AND status IN ('SUBMITTED', 'APPROVED')
  ) THEN
    RAISE EXCEPTION 'DUPLICATE_TRANSACTION_REFERENCE' USING ERRCODE = '23505';
  END IF;

  INSERT INTO public.payment_requests (
    purpose,
    application_id,
    plan_id,
    plan_code,
    expected_amount,
    currency,
    payment_method,
    sender_name,
    transaction_reference,
    transaction_reference_normalized,
    transfer_date,
    evidence_storage_path,
    evidence_mime_type,
    status,
    ip_hash,
    user_agent_hash
  )
  VALUES (
    'INITIAL_SUBSCRIPTION',
    v_app.id,
    v_plan.id,
    v_plan.code,
    v_plan.price_egp,
    v_plan.currency,
    'INSTAPAY',
    trim(p_sender_name),
    trim(p_transaction_reference),
    v_norm_ref,
    p_transfer_date,
    trim(p_evidence_storage_path),
    p_evidence_mime_type,
    'SUBMITTED',
    p_ip_hash,
    p_ua_hash
  )
  RETURNING * INTO v_pr;

  -- Uploading evidence NEVER activates the merchant! It sets application to PAYMENT_SUBMITTED.
  UPDATE public.merchant_applications
  SET status = 'PAYMENT_SUBMITTED',
      rejection_reason = NULL
  WHERE id = v_app.id;

  INSERT INTO public.webhook_events (event_type, idempotency_key, application_id, payload)
  VALUES (
    'payment.submitted',
    'payment.submitted:' || v_pr.id::text,
    v_app.id,
    jsonb_build_object(
      'payment_request_id', v_pr.id,
      'application_id', v_app.id,
      'purpose', 'INITIAL_SUBSCRIPTION',
      'plan_code', v_plan.code,
      'amount', v_pr.expected_amount,
      'currency', v_pr.currency,
      'transfer_date', p_transfer_date
    )
  )
  ON CONFLICT (idempotency_key) DO NOTHING;

  INSERT INTO public.audit_logs (actor_role, action, target_type, target_id, metadata)
  VALUES (
    'APPLICANT',
    'APPLICATION_PAYMENT_SUBMITTED',
    'payment_request',
    v_pr.id,
    jsonb_build_object(
      'application_id', v_app.id,
      'plan_code', v_plan.code,
      'expected_amount', v_plan.price_egp
    )
  );

  RETURN jsonb_build_object(
    'payment_request_id', v_pr.id,
    'application_id', v_app.id,
    'status', v_pr.status,
    'expected_amount', v_pr.expected_amount,
    'currency', v_pr.currency,
    'created_at', v_pr.created_at
  );
END;
$$;

-- Merchant Owner submits a renewal or plan payment request via InstaPay
CREATE OR REPLACE FUNCTION public.submit_merchant_renewal_payment(
  p_organization_id uuid,
  p_plan_code text,
  p_sender_name text,
  p_transaction_reference text,
  p_transfer_date date,
  p_evidence_storage_path text,
  p_evidence_mime_type text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_sub public.subscriptions%ROWTYPE;
  v_plan public.plans%ROWTYPE;
  v_norm_ref text;
  v_pr public.payment_requests%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = '28000';
  END IF;

  IF NOT public.is_org_owner(p_organization_id) THEN
    RAISE EXCEPTION 'FORBIDDEN_TENANT_ACCESS' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_sub
  FROM public.subscriptions
  WHERE organization_id = p_organization_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'SUBSCRIPTION_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_plan
  FROM public.plans
  WHERE code = lower(trim(COALESCE(p_plan_code, 'starter')))
    AND is_active = true
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PLAN_NOT_AVAILABLE' USING ERRCODE = 'P0002';
  END IF;

  v_norm_ref := upper(regexp_replace(trim(COALESCE(p_transaction_reference, '')), '[^A-Za-z0-9]+', '', 'g'));
  IF length(v_norm_ref) < 3 THEN
    RAISE EXCEPTION 'INVALID_TRANSACTION_REFERENCE' USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.payments
    WHERE payment_method = 'INSTAPAY' AND transaction_reference_normalized = v_norm_ref
  ) OR EXISTS (
    SELECT 1 FROM public.payment_requests
    WHERE payment_method = 'INSTAPAY'
      AND transaction_reference_normalized = v_norm_ref
      AND status IN ('SUBMITTED', 'APPROVED')
  ) THEN
    RAISE EXCEPTION 'DUPLICATE_TRANSACTION_REFERENCE' USING ERRCODE = '23505';
  END IF;

  INSERT INTO public.payment_requests (
    purpose,
    organization_id,
    subscription_id,
    plan_id,
    plan_code,
    expected_amount,
    currency,
    payment_method,
    sender_name,
    transaction_reference,
    transaction_reference_normalized,
    transfer_date,
    evidence_storage_path,
    evidence_mime_type,
    status,
    submitted_by_user_id
  )
  VALUES (
    CASE WHEN v_sub.plan_code IS DISTINCT FROM v_plan.code THEN 'PLAN_CHANGE' ELSE 'RENEWAL' END,
    p_organization_id,
    v_sub.id,
    v_plan.id,
    v_plan.code,
    v_plan.price_egp,
    v_plan.currency,
    'INSTAPAY',
    trim(p_sender_name),
    trim(p_transaction_reference),
    v_norm_ref,
    p_transfer_date,
    trim(p_evidence_storage_path),
    p_evidence_mime_type,
    'SUBMITTED',
    v_uid
  )
  RETURNING * INTO v_pr;

  INSERT INTO public.audit_logs (organization_id, actor_user_id, actor_role, action, target_type, target_id, metadata)
  VALUES (
    p_organization_id,
    v_uid,
    'OWNER',
    'RENEWAL_PAYMENT_SUBMITTED',
    'payment_request',
    v_pr.id,
    jsonb_build_object('plan_code', v_plan.code, 'expected_amount', v_plan.price_egp)
  );

  RETURN jsonb_build_object(
    'payment_request_id', v_pr.id,
    'status', v_pr.status,
    'expected_amount', v_pr.expected_amount,
    'currency', v_pr.currency,
    'created_at', v_pr.created_at
  );
END;
$$;

-- Preview admin-approved merchant invitation cleanly without revealing secret token
CREATE OR REPLACE FUNCTION public.get_merchant_invitation_preview(p_token_digest text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_result jsonb;
BEGIN
  SELECT jsonb_build_object(
    'invitation_id', mi.id,
    'email', mi.email,
    'status', CASE WHEN mi.status = 'PENDING' AND mi.expires_at <= now() THEN 'EXPIRED' ELSE mi.status END,
    'expires_at', mi.expires_at,
    'business_name', ma.business_name,
    'owner_name', ma.owner_name,
    'plan_name', p.name,
    'plan_code', p.code,
    'email_has_existing_account', EXISTS (
      SELECT 1 FROM public.profiles pr WHERE lower(pr.email) = lower(mi.email)
    )
  ) INTO v_result
  FROM public.merchant_invitations mi
  JOIN public.merchant_applications ma ON ma.id = mi.application_id
  JOIN public.plans p ON p.id = mi.plan_id
  WHERE mi.token_digest = p_token_digest
  LIMIT 1;

  RETURN v_result;
END;
$$;

-- Complete admin-approved merchant invitation (creates merchant org, owner membership, and activates paid subscription idempotently)
CREATE OR REPLACE FUNCTION public.complete_merchant_invitation(p_token_digest text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_user_email text;
  v_inv public.merchant_invitations%ROWTYPE;
  v_app public.merchant_applications%ROWTYPE;
  v_plan public.plans%ROWTYPE;
  v_pay public.payments%ROWTYPE;
  v_org_id uuid;
  v_branch_id uuid;
  v_sub_id uuid;
  v_clean_slug text;
  v_candidate_slug text;
  v_suffix integer := 0;
  v_period_start timestamptz;
  v_period_end timestamptz;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = '28000';
  END IF;

  SELECT lower(email) INTO v_user_email FROM public.profiles WHERE user_id = v_uid;

  SELECT * INTO v_inv
  FROM public.merchant_invitations
  WHERE token_digest = p_token_digest
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVITATION_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_app
  FROM public.merchant_applications
  WHERE id = v_inv.application_id
  FOR UPDATE;

  -- Idempotent replay if already accepted by same user
  IF v_inv.status = 'ACCEPTED' AND v_inv.accepted_by_user_id = v_uid AND v_app.provisioned_organization_id IS NOT NULL THEN
    RETURN jsonb_build_object(
      'organization_id', v_app.provisioned_organization_id,
      'idempotent_replay', true
    );
  END IF;

  IF v_inv.status <> 'PENDING' THEN
    RAISE EXCEPTION 'INVITATION_NOT_ACTIVE' USING ERRCODE = 'P0001';
  END IF;

  IF v_inv.expires_at <= now() THEN
    UPDATE public.merchant_invitations SET status = 'EXPIRED' WHERE id = v_inv.id;
    RAISE EXCEPTION 'INVITATION_EXPIRED' USING ERRCODE = 'P0001';
  END IF;

  IF v_user_email IS NULL OR lower(v_inv.email) <> v_user_email THEN
    RAISE EXCEPTION 'INVITATION_EMAIL_MISMATCH' USING ERRCODE = '42501';
  END IF;

  IF v_app.status NOT IN ('APPROVED', 'COMPLETED') THEN
    RAISE EXCEPTION 'APPLICATION_NOT_APPROVED' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_pay FROM public.payments WHERE id = v_inv.payment_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'CONFIRMED_PAYMENT_REQUIRED' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_plan FROM public.plans WHERE id = v_inv.plan_id;

  IF v_app.provisioned_organization_id IS NOT NULL THEN
    v_org_id := v_app.provisioned_organization_id;
    SELECT id INTO v_sub_id FROM public.subscriptions WHERE organization_id = v_org_id;
  ELSE
    v_clean_slug := lower(regexp_replace(trim(v_app.business_name), '[^a-z0-9]+', '-', 'g'));
    v_clean_slug := trim(both '-' FROM v_clean_slug);
    IF length(v_clean_slug) < 2 THEN
      v_clean_slug := 'shop-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 6);
    END IF;

    v_candidate_slug := v_clean_slug;
    WHILE EXISTS (SELECT 1 FROM public.organizations WHERE slug = v_candidate_slug) LOOP
      v_suffix := v_suffix + 1;
      v_candidate_slug := v_clean_slug || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 4);
      IF v_suffix > 10 THEN
        RAISE EXCEPTION 'SLUG_GENERATION_FAILED';
      END IF;
    END LOOP;

    INSERT INTO public.organizations (
      name, slug, category, phone_e164, preferred_language, status, migration_review_status
    )
    VALUES (
      v_app.business_name,
      v_candidate_slug,
      v_app.business_category,
      v_app.phone_e164,
      'ar',
      'ACTIVE',
      'NOT_REQUIRED'
    )
    RETURNING id INTO v_org_id;

    INSERT INTO public.branches (organization_id, name, phone_e164, is_default)
    VALUES (v_org_id, 'Main Branch', v_app.phone_e164, true)
    RETURNING id INTO v_branch_id;

    INSERT INTO public.organization_memberships (organization_id, user_id, role, default_branch_id, status)
    VALUES (v_org_id, v_uid, 'OWNER', v_branch_id, 'ACTIVE')
    ON CONFLICT (organization_id, user_id) DO UPDATE SET status = 'ACTIVE';

    v_period_start := now();
    v_period_end := v_period_start + make_interval(months => COALESCE(v_plan.billing_period_months, 1));

    INSERT INTO public.subscriptions (
      organization_id,
      plan_id,
      plan_code,
      status,
      starts_at,
      trial_starts_at,
      trial_ends_at,
      current_period_starts_at,
      current_period_ends_at,
      billing_provider,
      last_confirmed_payment_id,
      migration_review_status
    )
    VALUES (
      v_org_id,
      v_plan.id,
      v_plan.code,
      'ACTIVE',
      v_period_start,
      v_period_start,
      v_period_start,
      v_period_start,
      v_period_end,
      'INSTAPAY',
      v_pay.id,
      'NOT_REQUIRED'
    )
    RETURNING id INTO v_sub_id;

    INSERT INTO public.subscription_history (
      subscription_id,
      organization_id,
      plan_id,
      plan_code,
      event_type,
      payment_id,
      previous_status,
      new_status,
      period_starts_at,
      period_ends_at,
      actor_user_id,
      note
    )
    VALUES (
      v_sub_id,
      v_org_id,
      v_plan.id,
      v_plan.code,
      'ACTIVATED',
      v_pay.id,
      'PENDING_ACTIVATION',
      'ACTIVE',
      v_period_start,
      v_period_end,
      v_uid,
      'Activated upon completion of payment-verified merchant invitation'
    );

    UPDATE public.payments
    SET organization_id = v_org_id,
        subscription_id = v_sub_id
    WHERE id = v_pay.id;

    UPDATE public.payment_requests
    SET organization_id = v_org_id,
        subscription_id = v_sub_id
    WHERE id = v_pay.payment_request_id;
  END IF;

  UPDATE public.merchant_invitations
  SET status = 'ACCEPTED',
      accepted_by_user_id = v_uid,
      accepted_at = now()
  WHERE id = v_inv.id;

  UPDATE public.merchant_applications
  SET status = 'COMPLETED',
      provisioned_organization_id = v_org_id
  WHERE id = v_app.id;

  INSERT INTO public.audit_logs (organization_id, actor_user_id, actor_role, action, target_type, target_id, metadata)
  VALUES (
    v_org_id,
    v_uid,
    'OWNER',
    'MERCHANT_ACCOUNT_ACTIVATED',
    'merchant_invitation',
    v_inv.id,
    jsonb_build_object('application_id', v_app.id, 'payment_id', v_pay.id, 'plan_code', v_plan.code)
  );

  RETURN jsonb_build_object(
    'organization_id', v_org_id,
    'subscription_id', v_sub_id,
    'plan_code', v_plan.code,
    'idempotent_replay', false
  );
END;
$$;

-- =============================================================================
-- 8. SUPER ADMIN PAYMENT REVIEW, SUBSCRIPTION & ANALYTICS RPCS
-- =============================================================================

CREATE OR REPLACE FUNCTION public.admin_approve_payment_request(
  p_payment_request_id uuid,
  p_invitation_token_digest text DEFAULT NULL,
  p_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_pr public.payment_requests%ROWTYPE;
  v_plan public.plans%ROWTYPE;
  v_existing_payment public.payments%ROWTYPE;
  v_existing_inv public.merchant_invitations%ROWTYPE;
  v_app public.merchant_applications%ROWTYPE;
  v_sub public.subscriptions%ROWTYPE;
  v_payment_id uuid;
  v_inv_id uuid;
  v_base_time timestamptz;
  v_new_start timestamptz;
  v_new_end timestamptz;
  v_prev_status text;
  v_event_type text;
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'FORBIDDEN_PLATFORM_ADMIN' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_pr
  FROM public.payment_requests
  WHERE id = p_payment_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PAYMENT_REQUEST_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  -- Idempotent return if this exact request was already approved
  IF v_pr.status = 'APPROVED' THEN
    SELECT * INTO v_existing_payment FROM public.payments WHERE payment_request_id = v_pr.id;
    SELECT * INTO v_existing_inv FROM public.merchant_invitations WHERE payment_id = v_existing_payment.id;
    RETURN jsonb_build_object(
      'payment_request_id', v_pr.id,
      'payment_id', v_existing_payment.id,
      'purpose', v_pr.purpose,
      'application_id', v_pr.application_id,
      'organization_id', v_pr.organization_id,
      'invitation_id', v_existing_inv.id,
      'idempotent_replay', true
    );
  END IF;

  IF v_pr.status NOT IN ('PENDING_VERIFICATION', 'SUBMITTED', 'CORRECTION_REQUIRED') THEN
    RAISE EXCEPTION 'PAYMENT_REQUEST_ALREADY_FINALIZED' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_plan FROM public.plans WHERE id = v_pr.plan_id;

  -- Enforce duplicate bank transaction protection strictly even under concurrency
  IF EXISTS (
    SELECT 1 FROM public.payments
    WHERE payment_method = v_pr.payment_method
      AND transaction_reference_normalized = v_pr.transaction_reference_normalized
  ) THEN
    RAISE EXCEPTION 'DUPLICATE_TRANSACTION_REFERENCE' USING ERRCODE = '23505';
  END IF;

  v_payment_id := gen_random_uuid();
  INSERT INTO public.payments (
    id,
    payment_request_id,
    application_id,
    organization_id,
    subscription_id,
    plan_id,
    plan_code,
    amount,
    currency,
    payment_method,
    transaction_reference_normalized,
    transfer_date,
    paid_at,
    verified_by,
    metadata
  )
  VALUES (
    v_payment_id,
    v_pr.id,
    v_pr.application_id,
    v_pr.organization_id,
    v_pr.subscription_id,
    v_plan.id,
    v_plan.code,
    v_pr.expected_amount,
    v_pr.currency,
    v_pr.payment_method,
    v_pr.transaction_reference_normalized,
    v_pr.transfer_date,
    now(),
    v_uid,
    jsonb_build_object('sender_name', v_pr.sender_name, 'note', NULLIF(trim(COALESCE(p_note, '')), ''))
  );

  UPDATE public.payment_requests
  SET status = 'APPROVED',
      verified_by = v_uid,
      verified_at = now(),
      rejection_reason = NULL,
      correction_note = NULL
  WHERE id = v_pr.id;

  IF v_pr.purpose = 'INITIAL_SUBSCRIPTION' THEN
    IF p_invitation_token_digest IS NULL OR length(trim(p_invitation_token_digest)) < 16 THEN
      RAISE EXCEPTION 'INVITATION_TOKEN_DIGEST_REQUIRED' USING ERRCODE = '22023';
    END IF;

    SELECT * INTO v_app
    FROM public.merchant_applications
    WHERE id = v_pr.application_id
    FOR UPDATE;

    UPDATE public.merchant_applications
    SET status = 'APPROVED',
        reviewed_by = v_uid,
        reviewed_at = now(),
        rejection_reason = NULL
    WHERE id = v_app.id;

    v_inv_id := gen_random_uuid();
    INSERT INTO public.merchant_invitations (
      id,
      application_id,
      payment_id,
      plan_id,
      email,
      token_digest,
      status,
      invited_by,
      expires_at
    )
    VALUES (
      v_inv_id,
      v_app.id,
      v_payment_id,
      v_plan.id,
      lower(v_app.email),
      p_invitation_token_digest,
      'PENDING',
      v_uid,
      now() + interval '7 days'
    );

    INSERT INTO public.audit_logs (actor_user_id, actor_role, action, target_type, target_id, metadata)
    VALUES (
      v_uid,
      'PLATFORM_ADMIN',
      'ADMIN_APPROVED_APPLICATION_PAYMENT',
      'payment_request',
      v_pr.id,
      jsonb_build_object(
        'application_id', v_app.id,
        'payment_id', v_payment_id,
        'invitation_id', v_inv_id,
        'plan_code', v_plan.code
      )
    );

    RETURN jsonb_build_object(
      'payment_request_id', v_pr.id,
      'payment_id', v_payment_id,
      'purpose', v_pr.purpose,
      'application_id', v_app.id,
      'invitation_id', v_inv_id,
      'owner_email', lower(v_app.email),
      'business_name', v_app.business_name,
      'idempotent_replay', false
    );
  ELSE
    -- Renewal or Plan Change: early renewal MUST extend existing expiration rather than discarding remaining paid days!
    SELECT * INTO v_sub
    FROM public.subscriptions
    WHERE organization_id = v_pr.organization_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'SUBSCRIPTION_NOT_FOUND' USING ERRCODE = 'P0002';
    END IF;

    v_prev_status := v_sub.status;
    v_new_start := now();
    IF v_sub.status = 'ACTIVE' AND v_sub.current_period_ends_at IS NOT NULL AND v_sub.current_period_ends_at > now() THEN
      v_base_time := v_sub.current_period_ends_at;
      v_event_type := 'EARLY_RENEWAL_EXTENDED';
    ELSE
      v_base_time := now();
      v_event_type := 'RENEWED';
    END IF;

    v_new_end := v_base_time + make_interval(months => COALESCE(v_plan.billing_period_months, 1));

    UPDATE public.subscriptions
    SET
      plan_id = v_plan.id,
      plan_code = v_plan.code,
      status = 'ACTIVE',
      starts_at = COALESCE(starts_at, v_new_start),
      current_period_starts_at = COALESCE(current_period_starts_at, v_new_start),
      current_period_ends_at = v_new_end,
      billing_provider = 'INSTAPAY',
      last_confirmed_payment_id = v_payment_id,
      expired_at = NULL,
      suspended_at = NULL,
      cancelled_at = NULL,
      renewal_reminder_7d_sent_at = NULL,
      renewal_reminder_3d_sent_at = NULL,
      migration_review_status = CASE
        WHEN migration_review_status = 'PENDING_REVIEW' THEN 'CONVERTED_TO_PAID'
        ELSE migration_review_status
      END,
      updated_by = v_uid
    WHERE id = v_sub.id;

    UPDATE public.organizations
    SET migration_review_status = CASE
      WHEN migration_review_status = 'PENDING_REVIEW' THEN 'REVIEWED'
      ELSE migration_review_status
    END
    WHERE id = v_pr.organization_id;

    INSERT INTO public.subscription_history (
      subscription_id,
      organization_id,
      plan_id,
      plan_code,
      event_type,
      payment_id,
      previous_status,
      new_status,
      period_starts_at,
      period_ends_at,
      actor_user_id,
      note
    )
    VALUES (
      v_sub.id,
      v_pr.organization_id,
      v_plan.id,
      v_plan.code,
      v_event_type,
      v_payment_id,
      v_prev_status,
      'ACTIVE',
      v_new_start,
      v_new_end,
      v_uid,
      COALESCE(NULLIF(trim(COALESCE(p_note, '')), ''), 'Confirmed InstaPay renewal payment')
    );

    INSERT INTO public.notifications (organization_id, subscription_id, type, title, body, metadata)
    VALUES (
      v_pr.organization_id,
      v_sub.id,
      'PAYMENT_APPROVED',
      'تم تأكيد الدفع وتجديد الاشتراك',
      'تم اعتماد تحويل إنستا باي وتمديد اشتراكك بنجاح.',
      jsonb_build_object('payment_id', v_payment_id, 'period_ends_at', v_new_end)
    );

    INSERT INTO public.audit_logs (organization_id, actor_user_id, actor_role, action, target_type, target_id, metadata)
    VALUES (
      v_pr.organization_id,
      v_uid,
      'PLATFORM_ADMIN',
      'ADMIN_APPROVED_RENEWAL_PAYMENT',
      'payment_request',
      v_pr.id,
      jsonb_build_object(
        'payment_id', v_payment_id,
        'event_type', v_event_type,
        'period_ends_at', v_new_end
      )
    );

    RETURN jsonb_build_object(
      'payment_request_id', v_pr.id,
      'payment_id', v_payment_id,
      'purpose', v_pr.purpose,
      'organization_id', v_pr.organization_id,
      'subscription_id', v_sub.id,
      'period_ends_at', v_new_end,
      'event_type', v_event_type,
      'idempotent_replay', false
    );
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_reject_payment_request(
  p_payment_request_id uuid,
  p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_pr public.payment_requests%ROWTYPE;
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'FORBIDDEN_PLATFORM_ADMIN' USING ERRCODE = '42501';
  END IF;

  IF p_reason IS NULL OR length(trim(p_reason)) < 3 THEN
    RAISE EXCEPTION 'REJECTION_REASON_REQUIRED' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_pr FROM public.payment_requests WHERE id = p_payment_request_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'PAYMENT_REQUEST_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  IF v_pr.status = 'APPROVED' THEN
    RAISE EXCEPTION 'CANNOT_REJECT_APPROVED_PAYMENT' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.payment_requests
  SET status = 'REJECTED',
      verified_by = v_uid,
      verified_at = now(),
      rejection_reason = trim(p_reason),
      correction_note = NULL
  WHERE id = v_pr.id;

  IF v_pr.application_id IS NOT NULL THEN
    UPDATE public.merchant_applications
    SET status = 'REJECTED',
        reviewed_by = v_uid,
        reviewed_at = now(),
        rejection_reason = trim(p_reason)
    WHERE id = v_pr.application_id;
  END IF;

  IF v_pr.organization_id IS NOT NULL THEN
    INSERT INTO public.notifications (organization_id, subscription_id, type, title, body, metadata)
    VALUES (
      v_pr.organization_id,
      v_pr.subscription_id,
      'PAYMENT_REJECTED',
      'تم رفض طلب الدفع',
      trim(p_reason),
      jsonb_build_object('payment_request_id', v_pr.id)
    );
  END IF;

  INSERT INTO public.audit_logs (organization_id, actor_user_id, actor_role, action, target_type, target_id, metadata)
  VALUES (
    v_pr.organization_id,
    v_uid,
    'PLATFORM_ADMIN',
    'ADMIN_REJECTED_PAYMENT_REQUEST',
    'payment_request',
    v_pr.id,
    jsonb_build_object('reason', trim(p_reason), 'application_id', v_pr.application_id)
  );

  RETURN jsonb_build_object('payment_request_id', v_pr.id, 'status', 'REJECTED');
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_request_payment_correction(
  p_payment_request_id uuid,
  p_note text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_pr public.payment_requests%ROWTYPE;
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'FORBIDDEN_PLATFORM_ADMIN' USING ERRCODE = '42501';
  END IF;

  IF p_note IS NULL OR length(trim(p_note)) < 3 THEN
    RAISE EXCEPTION 'CORRECTION_NOTE_REQUIRED' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_pr FROM public.payment_requests WHERE id = p_payment_request_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'PAYMENT_REQUEST_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  IF v_pr.status = 'APPROVED' THEN
    RAISE EXCEPTION 'CANNOT_MODIFY_APPROVED_PAYMENT' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.payment_requests
  SET status = 'CORRECTION_REQUIRED',
      verified_by = v_uid,
      verified_at = now(),
      correction_note = trim(p_note)
  WHERE id = v_pr.id;

  IF v_pr.application_id IS NOT NULL THEN
    UPDATE public.merchant_applications
    SET status = 'CORRECTION_REQUIRED',
        reviewed_by = v_uid,
        reviewed_at = now(),
        rejection_reason = trim(p_note)
    WHERE id = v_pr.application_id;
  END IF;

  IF v_pr.organization_id IS NOT NULL THEN
    INSERT INTO public.notifications (organization_id, subscription_id, type, title, body, metadata)
    VALUES (
      v_pr.organization_id,
      v_pr.subscription_id,
      'PAYMENT_CORRECTION_REQUIRED',
      'مطلوب تصحيح إثبات الدفع',
      trim(p_note),
      jsonb_build_object('payment_request_id', v_pr.id)
    );
  END IF;

  INSERT INTO public.audit_logs (organization_id, actor_user_id, actor_role, action, target_type, target_id, metadata)
  VALUES (
    v_pr.organization_id,
    v_uid,
    'PLATFORM_ADMIN',
    'ADMIN_REQUESTED_PAYMENT_CORRECTION',
    'payment_request',
    v_pr.id,
    jsonb_build_object('note', trim(p_note), 'application_id', v_pr.application_id)
  );

  RETURN jsonb_build_object('payment_request_id', v_pr.id, 'status', 'CORRECTION_REQUIRED');
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_reissue_merchant_invitation(
  p_application_id uuid,
  p_new_token_digest text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_inv public.merchant_invitations%ROWTYPE;
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'FORBIDDEN_PLATFORM_ADMIN' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_inv
  FROM public.merchant_invitations
  WHERE application_id = p_application_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVITATION_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  IF v_inv.status = 'ACCEPTED' THEN
    RAISE EXCEPTION 'INVITATION_ALREADY_ACCEPTED' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.merchant_invitations
  SET token_digest = p_new_token_digest,
      status = 'PENDING',
      expires_at = now() + interval '7 days',
      invited_by = v_uid
  WHERE id = v_inv.id;

  INSERT INTO public.audit_logs (actor_user_id, actor_role, action, target_type, target_id, metadata)
  VALUES (
    v_uid,
    'PLATFORM_ADMIN',
    'ADMIN_REISSUED_MERCHANT_INVITATION',
    'merchant_invitation',
    v_inv.id,
    jsonb_build_object('application_id', p_application_id)
  );

  RETURN jsonb_build_object('invitation_id', v_inv.id, 'email', v_inv.email);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_update_subscription(
  p_organization_id uuid,
  p_status text,
  p_plan_code text DEFAULT 'starter',
  p_period_days integer DEFAULT 30
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_sub public.subscriptions%ROWTYPE;
  v_plan public.plans%ROWTYPE;
  v_prev_status text;
  v_new_end timestamptz;
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'FORBIDDEN_PLATFORM_ADMIN' USING ERRCODE = '42501';
  END IF;

  IF p_status NOT IN ('PENDING_ACTIVATION', 'TRIAL', 'ACTIVE', 'EXPIRED', 'SUSPENDED', 'CANCELLED') THEN
    RAISE EXCEPTION 'INVALID_SUBSCRIPTION_STATUS' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_sub FROM public.subscriptions WHERE organization_id = p_organization_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'SUBSCRIPTION_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_plan FROM public.plans WHERE code = COALESCE(NULLIF(trim(p_plan_code), ''), v_sub.plan_code) LIMIT 1;
  v_prev_status := v_sub.status;

  IF p_status = 'ACTIVE' THEN
    v_new_end := CASE
      WHEN v_sub.status = 'ACTIVE' AND v_sub.current_period_ends_at IS NOT NULL AND v_sub.current_period_ends_at > now()
        THEN v_sub.current_period_ends_at + make_interval(days => GREATEST(COALESCE(p_period_days, 30), 1))
      ELSE now() + make_interval(days => GREATEST(COALESCE(p_period_days, 30), 1))
    END;
  ELSIF p_status = 'EXPIRED' THEN
    v_new_end := now() - interval '1 second';
  ELSE
    v_new_end := v_sub.current_period_ends_at;
  END IF;

  UPDATE public.subscriptions
  SET
    status = p_status,
    plan_id = COALESCE(v_plan.id, plan_id),
    plan_code = COALESCE(v_plan.code, plan_code),
    starts_at = CASE WHEN p_status = 'ACTIVE' THEN COALESCE(starts_at, now()) ELSE starts_at END,
    current_period_starts_at = CASE WHEN p_status = 'ACTIVE' THEN COALESCE(current_period_starts_at, now()) ELSE current_period_starts_at END,
    current_period_ends_at = v_new_end,
    trial_ends_at = CASE
      WHEN p_status = 'TRIAL' THEN now() + make_interval(days => GREATEST(COALESCE(p_period_days, 14), 1))
      ELSE trial_ends_at
    END,
    expired_at = CASE WHEN p_status = 'EXPIRED' THEN now() ELSE NULL END,
    suspended_at = CASE WHEN p_status = 'SUSPENDED' THEN now() ELSE NULL END,
    cancelled_at = CASE WHEN p_status = 'CANCELLED' THEN now() ELSE NULL END,
    billing_provider = COALESCE(billing_provider, 'MANUAL'),
    updated_by = v_uid
  WHERE id = v_sub.id
  RETURNING * INTO v_sub;

  INSERT INTO public.subscription_history (
    subscription_id,
    organization_id,
    plan_id,
    plan_code,
    event_type,
    previous_status,
    new_status,
    period_starts_at,
    period_ends_at,
    actor_user_id,
    note
  )
  VALUES (
    v_sub.id,
    p_organization_id,
    v_sub.plan_id,
    v_sub.plan_code,
    CASE
      WHEN p_status = 'EXPIRED' THEN 'EXPIRED'
      WHEN p_status = 'SUSPENDED' THEN 'SUSPENDED'
      WHEN p_status = 'CANCELLED' THEN 'CANCELLED'
      ELSE 'ACTIVATED'
    END,
    v_prev_status,
    p_status,
    v_sub.current_period_starts_at,
    v_sub.current_period_ends_at,
    v_uid,
    'Platform admin subscription status change'
  );

  INSERT INTO public.audit_logs (organization_id, actor_user_id, actor_role, action, target_type, target_id, metadata)
  VALUES (
    p_organization_id,
    v_uid,
    'PLATFORM_ADMIN',
    'ADMIN_SUBSCRIPTION_UPDATED',
    'subscription',
    v_sub.id,
    jsonb_build_object('status', p_status, 'plan_code', v_sub.plan_code)
  );

  RETURN jsonb_build_object(
    'subscription_id', v_sub.id,
    'organization_id', v_sub.organization_id,
    'status', v_sub.status,
    'plan_code', v_sub.plan_code,
    'current_period_ends_at', v_sub.current_period_ends_at
  );
END;
$$;

-- Non-destructive migration review RPC for pre-upgrade existing merchants
CREATE OR REPLACE FUNCTION public.admin_review_legacy_merchant(
  p_organization_id uuid,
  p_decision text,
  p_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_sub public.subscriptions%ROWTYPE;
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'FORBIDDEN_PLATFORM_ADMIN' USING ERRCODE = '42501';
  END IF;

  IF p_decision NOT IN ('REQUIRE_PAYMENT_EXPIRE', 'KEEP_LEGACY_TRIAL_UNTIL_END') THEN
    RAISE EXCEPTION 'INVALID_MIGRATION_DECISION' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_sub FROM public.subscriptions WHERE organization_id = p_organization_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'SUBSCRIPTION_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  IF p_decision = 'REQUIRE_PAYMENT_EXPIRE' THEN
    UPDATE public.subscriptions
    SET status = 'EXPIRED',
        expired_at = now(),
        migration_review_status = 'EXPIRED_UNPAID',
        migration_review_note = p_note,
        migration_reviewed_by = v_uid,
        migration_reviewed_at = now()
    WHERE id = v_sub.id;
  ELSE
    UPDATE public.subscriptions
    SET migration_review_status = 'GRANDFATHERED',
        migration_review_note = p_note,
        migration_reviewed_by = v_uid,
        migration_reviewed_at = now()
    WHERE id = v_sub.id;
  END IF;

  UPDATE public.organizations
  SET migration_review_status = 'REVIEWED'
  WHERE id = p_organization_id;

  INSERT INTO public.subscription_history (
    subscription_id,
    organization_id,
    plan_id,
    plan_code,
    event_type,
    previous_status,
    new_status,
    actor_user_id,
    note
  )
  VALUES (
    v_sub.id,
    p_organization_id,
    v_sub.plan_id,
    v_sub.plan_code,
    'MIGRATION_REVIEWED',
    v_sub.status,
    CASE WHEN p_decision = 'REQUIRE_PAYMENT_EXPIRE' THEN 'EXPIRED' ELSE v_sub.status END,
    v_uid,
    COALESCE(p_note, p_decision)
  );

  INSERT INTO public.audit_logs (organization_id, actor_user_id, actor_role, action, target_type, target_id, metadata)
  VALUES (
    p_organization_id,
    v_uid,
    'PLATFORM_ADMIN',
    'ADMIN_LEGACY_MERCHANT_REVIEWED',
    'organization',
    p_organization_id,
    jsonb_build_object('decision', p_decision)
  );

  RETURN jsonb_build_object('organization_id', p_organization_id, 'decision', p_decision);
END;
$$;

-- Full Super Admin real-data platform analytics & KPIs
CREATE OR REPLACE FUNCTION public.admin_get_dashboard_analytics()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_total_merchants bigint := 0;
  v_merchants_30d bigint := 0;
  v_merchants_prev_30d bigint := 0;
  v_growth_rate numeric := 0;
  v_renewals bigint := 0;
  v_renewal_denom bigint := 0;
  v_renewal_rate numeric := 0;
  v_churned bigint := 0;
  v_churn_rate numeric := 0;
  v_result jsonb;
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'FORBIDDEN_PLATFORM_ADMIN' USING ERRCODE = '42501';
  END IF;

  SELECT count(*) INTO v_total_merchants
  FROM public.organizations WHERE deleted_at IS NULL;

  SELECT count(*) INTO v_merchants_30d
  FROM public.organizations
  WHERE deleted_at IS NULL AND created_at >= now() - interval '30 days';

  SELECT count(*) INTO v_merchants_prev_30d
  FROM public.organizations
  WHERE deleted_at IS NULL
    AND created_at >= now() - interval '60 days'
    AND created_at < now() - interval '30 days';

  IF v_merchants_prev_30d > 0 THEN
    v_growth_rate := ROUND(((v_merchants_30d - v_merchants_prev_30d)::numeric / v_merchants_prev_30d) * 100, 1);
  ELSIF v_merchants_30d > 0 THEN
    v_growth_rate := 100;
  END IF;

  SELECT
    count(DISTINCT CASE WHEN event_type IN ('RENEWED', 'EARLY_RENEWAL_EXTENDED') THEN subscription_id END),
    count(DISTINCT CASE WHEN event_type IN ('RENEWED', 'EARLY_RENEWAL_EXTENDED', 'EXPIRED', 'CANCELLED') THEN subscription_id END)
  INTO v_renewals, v_renewal_denom
  FROM public.subscription_history;

  IF v_renewal_denom > 0 THEN
    v_renewal_rate := ROUND((v_renewals::numeric / v_renewal_denom) * 100, 1);
  END IF;

  SELECT count(*) INTO v_churned
  FROM public.organizations o
  LEFT JOIN public.subscriptions s ON s.organization_id = o.id
  WHERE o.deleted_at IS NULL
    AND (
      o.status = 'SUSPENDED'
      OR s.status IN ('CANCELLED', 'SUSPENDED', 'EXPIRED')
      OR (s.status = 'ACTIVE' AND s.current_period_ends_at <= now())
    );

  IF v_total_merchants > 0 THEN
    v_churn_rate := ROUND((v_churned::numeric / v_total_merchants) * 100, 1);
  END IF;

  SELECT jsonb_build_object(
    'total_registered_merchants', v_total_merchants,
    'active_merchants', (SELECT count(*) FROM public.organizations WHERE status = 'ACTIVE' AND deleted_at IS NULL),
    'pending_merchant_applications', (
      SELECT count(*) FROM public.merchant_applications
      WHERE status IN ('PENDING_PAYMENT', 'PAYMENT_SUBMITTED', 'CORRECTION_REQUIRED', 'APPROVED')
    ),
    'pending_payment_requests', (
      SELECT count(*) FROM public.payment_requests WHERE status IN ('PENDING_VERIFICATION', 'SUBMITTED', 'CORRECTION_REQUIRED')
    ),
    'pending_migration_reviews', (
      SELECT count(*) FROM public.organizations WHERE deleted_at IS NULL AND migration_review_status = 'PENDING_REVIEW'
    ),
    'active_subscriptions', (
      SELECT count(*) FROM public.subscriptions s
      JOIN public.organizations o ON o.id = s.organization_id
      WHERE o.deleted_at IS NULL AND o.status = 'ACTIVE'
        AND s.status = 'ACTIVE' AND (s.current_period_ends_at IS NULL OR s.current_period_ends_at > now())
    ),
    'expired_subscriptions', (
      SELECT count(*) FROM public.subscriptions
      WHERE status = 'EXPIRED'
        OR (status = 'ACTIVE' AND current_period_ends_at <= now())
        OR (status = 'TRIAL' AND trial_ends_at <= now())
    ),
    'suspended_merchants', (
      SELECT count(*) FROM public.organizations o
      LEFT JOIN public.subscriptions s ON s.organization_id = o.id
      WHERE o.deleted_at IS NULL AND (o.status = 'SUSPENDED' OR s.status = 'SUSPENDED')
    ),
    'total_loyalty_programs', (SELECT count(*) FROM public.loyalty_programs WHERE deleted_at IS NULL),
    'published_programs', (SELECT count(*) FROM public.loyalty_programs WHERE status = 'PUBLISHED' AND deleted_at IS NULL),
    'total_issued_customer_cards', (SELECT count(*) FROM public.digital_cards),
    'total_customers', (SELECT count(*) FROM public.customers WHERE deleted_at IS NULL AND status <> 'ANONYMIZED'),
    'total_recorded_visits', (SELECT count(*) FROM public.visits WHERE status = 'CONFIRMED'),
    'total_redeemed_rewards', (SELECT count(*) FROM public.rewards WHERE status = 'REDEEMED'),
    'monthly_recurring_revenue', (
      SELECT COALESCE(SUM(ROUND(p.price_egp / GREATEST(p.billing_period_months, 1), 2)), 0)
      FROM public.subscriptions s
      JOIN public.organizations o ON o.id = s.organization_id
      JOIN public.plans p ON p.id = s.plan_id
      WHERE o.deleted_at IS NULL AND o.status = 'ACTIVE'
        AND s.status = 'ACTIVE' AND (s.current_period_ends_at IS NULL OR s.current_period_ends_at > now())
    ),
    'actual_collected_revenue', (SELECT COALESCE(SUM(amount), 0) FROM public.payments),
    'merchants_last_30d', v_merchants_30d,
    'merchants_prev_30d', v_merchants_prev_30d,
    'merchant_growth_rate', v_growth_rate,
    'subscription_renewal_rate', v_renewal_rate,
    'merchant_churn_rate', v_churn_rate
  ) INTO v_result;

  INSERT INTO public.audit_logs (actor_user_id, actor_role, action, target_type, metadata)
  VALUES (v_uid, 'PLATFORM_ADMIN', 'ADMIN_VIEWED_PLATFORM_STATS', 'platform', '{}'::jsonb);

  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_get_platform_stats()
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT public.admin_get_dashboard_analytics();
$$;

-- Server-only automated lifecycle processor: emits 7d / 3d reminders + marks expired subscriptions + queues webhook events
CREATE OR REPLACE FUNCTION public.process_subscription_lifecycle()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_sub RECORD;
  v_exp_count integer := 0;
  v_7d_count integer := 0;
  v_3d_count integer := 0;
  v_period_key text;
BEGIN
  -- 1. Mark overdue ACTIVE or TRIAL subscriptions as EXPIRED
  FOR v_sub IN
    SELECT s.*, p.code AS resolved_plan_code
    FROM public.subscriptions s
    LEFT JOIN public.plans p ON p.id = s.plan_id
    WHERE (
      (s.status = 'ACTIVE' AND s.current_period_ends_at IS NOT NULL AND s.current_period_ends_at <= now())
      OR (s.status = 'TRIAL' AND s.trial_ends_at IS NOT NULL AND s.trial_ends_at <= now())
    )
    FOR UPDATE OF s
  LOOP
    UPDATE public.subscriptions
    SET status = 'EXPIRED',
        expired_at = now()
    WHERE id = v_sub.id;

    INSERT INTO public.subscription_history (
      subscription_id, organization_id, plan_id, plan_code, event_type,
      previous_status, new_status, period_ends_at, note
    )
    VALUES (
      v_sub.id,
      v_sub.organization_id,
      v_sub.plan_id,
      COALESCE(v_sub.resolved_plan_code, v_sub.plan_code),
      'EXPIRED',
      v_sub.status,
      'EXPIRED',
      COALESCE(v_sub.current_period_ends_at, v_sub.trial_ends_at),
      'Automated expiration at period end'
    );

    INSERT INTO public.notifications (organization_id, subscription_id, type, title, body, metadata)
    VALUES (
      v_sub.organization_id,
      v_sub.id,
      'SUBSCRIPTION_EXPIRED',
      'انتهت صلاحية الاشتراك',
      'انتهى اشتراك متجرك. تم إيقاف تسجيل العملاء والزيارات الجدد مع الحفاظ على جميع البيانات. يمكنك التجديد عبر إنستا باي الآن.',
      jsonb_build_object('expired_at', now())
    );

    v_period_key := to_char(COALESCE(v_sub.current_period_ends_at, v_sub.trial_ends_at, now()), 'YYYYMMDDHH24');
    INSERT INTO public.webhook_events (event_type, idempotency_key, organization_id, payload)
    VALUES (
      'subscription.expired',
      'sub.expired:' || v_sub.id::text || ':' || v_period_key,
      v_sub.organization_id,
      jsonb_build_object(
        'subscription_id', v_sub.id,
        'organization_id', v_sub.organization_id,
        'plan_code', v_sub.plan_code,
        'expired_at', COALESCE(v_sub.current_period_ends_at, v_sub.trial_ends_at)
      )
    )
    ON CONFLICT (idempotency_key) DO NOTHING;

    v_exp_count := v_exp_count + 1;
  END LOOP;

  -- 2. 7-day renewal reminder
  FOR v_sub IN
    SELECT s.*
    FROM public.subscriptions s
    WHERE s.status = 'ACTIVE'
      AND s.current_period_ends_at IS NOT NULL
      AND s.current_period_ends_at > now() + interval '3 days'
      AND s.current_period_ends_at <= now() + interval '7 days'
      AND s.renewal_reminder_7d_sent_at IS NULL
    FOR UPDATE
  LOOP
    UPDATE public.subscriptions SET renewal_reminder_7d_sent_at = now() WHERE id = v_sub.id;

    INSERT INTO public.notifications (organization_id, subscription_id, type, title, body, metadata)
    VALUES (
      v_sub.organization_id,
      v_sub.id,
      'SUBSCRIPTION_EXPIRING_7D',
      'تذكير: باقي أقل من ٧ أيام على انتهاء اشتراكك',
      'يمكنك تجديد الاشتراك مبكراً عبر إنستا باي وسيتم تمديد المدة المتبقية تلقائياً دون خسارة أي أيام.',
      jsonb_build_object('days_window', 7, 'period_ends_at', v_sub.current_period_ends_at)
    );

    v_period_key := to_char(v_sub.current_period_ends_at, 'YYYYMMDD');
    INSERT INTO public.webhook_events (event_type, idempotency_key, organization_id, payload)
    VALUES (
      'subscription.expiring',
      'sub.expiring7d:' || v_sub.id::text || ':' || v_period_key,
      v_sub.organization_id,
      jsonb_build_object(
        'subscription_id', v_sub.id,
        'organization_id', v_sub.organization_id,
        'days_remaining', 7,
        'period_ends_at', v_sub.current_period_ends_at
      )
    )
    ON CONFLICT (idempotency_key) DO NOTHING;

    v_7d_count := v_7d_count + 1;
  END LOOP;

  -- 3. 3-day renewal reminder
  FOR v_sub IN
    SELECT s.*
    FROM public.subscriptions s
    WHERE s.status = 'ACTIVE'
      AND s.current_period_ends_at IS NOT NULL
      AND s.current_period_ends_at > now()
      AND s.current_period_ends_at <= now() + interval '3 days'
      AND s.renewal_reminder_3d_sent_at IS NULL
    FOR UPDATE
  LOOP
    UPDATE public.subscriptions SET renewal_reminder_3d_sent_at = now() WHERE id = v_sub.id;

    INSERT INTO public.notifications (organization_id, subscription_id, type, title, body, metadata)
    VALUES (
      v_sub.organization_id,
      v_sub.id,
      'SUBSCRIPTION_EXPIRING_3D',
      'تنبيه عاجل: باقي ٣ أيام أو أقل على انتهاء الاشتراك',
      'جدد اشتراكك الآن لتجنب توقف تسجيل الزيارات واستبدال المكافآت.',
      jsonb_build_object('days_window', 3, 'period_ends_at', v_sub.current_period_ends_at)
    );

    v_period_key := to_char(v_sub.current_period_ends_at, 'YYYYMMDD');
    INSERT INTO public.webhook_events (event_type, idempotency_key, organization_id, payload)
    VALUES (
      'subscription.expiring',
      'sub.expiring3d:' || v_sub.id::text || ':' || v_period_key,
      v_sub.organization_id,
      jsonb_build_object(
        'subscription_id', v_sub.id,
        'organization_id', v_sub.organization_id,
        'days_remaining', 3,
        'period_ends_at', v_sub.current_period_ends_at
      )
    )
    ON CONFLICT (idempotency_key) DO NOTHING;

    v_3d_count := v_3d_count + 1;
  END LOOP;

  RETURN jsonb_build_object(
    'expired_count', v_exp_count,
    'reminders_7d', v_7d_count,
    'reminders_3d', v_3d_count
  );
END;
$$;

-- Restrict server-only onboarding/billing/lifecycle RPCs to service_role
REVOKE EXECUTE ON FUNCTION public.submit_merchant_application(text, text, text, text, text, text, text, text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.get_merchant_application_by_access_digest(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.submit_application_payment_evidence(uuid, text, text, text, date, text, text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.get_merchant_invitation_preview(text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.process_subscription_lifecycle() FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.submit_merchant_application(text, text, text, text, text, text, text, text, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.get_merchant_application_by_access_digest(uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.submit_application_payment_evidence(uuid, text, text, text, date, text, text, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.get_merchant_invitation_preview(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.process_subscription_lifecycle() TO service_role;
