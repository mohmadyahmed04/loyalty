-- Loyalty Studio MVP V1 — Core Schema
-- Shared multi-tenant PostgreSQL schema with composite tenant foreign keys,
-- strict check constraints, immutable ledger triggers, and future Wallet channel readiness.

-- 1. Helper trigger for updated_at timestamps
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- 2. JSONB validation helpers for card design and loyalty offer configurations
CREATE OR REPLACE FUNCTION public.validate_design_config(cfg jsonb)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
AS $$
BEGIN
  IF cfg IS NULL OR jsonb_typeof(cfg) <> 'object' THEN
    RETURN false;
  END IF;

  IF NOT (
    cfg ? 'backgroundColor' AND jsonb_typeof(cfg->'backgroundColor') = 'string' AND
    cfg ? 'primaryTextColor' AND jsonb_typeof(cfg->'primaryTextColor') = 'string' AND
    cfg ? 'secondaryTextColor' AND jsonb_typeof(cfg->'secondaryTextColor') = 'string' AND
    cfg ? 'accentColor' AND jsonb_typeof(cfg->'accentColor') = 'string' AND
    cfg ? 'stampIcon' AND jsonb_typeof(cfg->'stampIcon') = 'string' AND
    cfg ? 'rewardIcon' AND jsonb_typeof(cfg->'rewardIcon') = 'string' AND
    cfg ? 'cardLayout' AND jsonb_typeof(cfg->'cardLayout') = 'string' AND
    cfg ? 'fontFamily' AND jsonb_typeof(cfg->'fontFamily') = 'string' AND
    cfg ? 'cardRadius' AND jsonb_typeof(cfg->'cardRadius') = 'string'
  ) THEN
    RETURN false;
  END IF;

  IF NOT (cfg->>'cardLayout' IN ('classic_grid', 'minimal_row', 'editorial_split', 'compact_badge')) THEN
    RETURN false;
  END IF;

  IF NOT (cfg->>'cardRadius' IN ('sm', 'md', 'lg', 'xl', '2xl')) THEN
    RETURN false;
  END IF;

  IF NOT (cfg->>'stampIcon' IN (
    'coffee', 'star', 'heart', 'gift', 'scissors',
    'car', 'burger', 'pizza', 'dumbbell', 'check'
  )) THEN
    RETURN false;
  END IF;

  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.validate_offer_config(cfg jsonb)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_required integer;
  v_per_visit integer;
BEGIN
  IF cfg IS NULL OR jsonb_typeof(cfg) <> 'object' THEN
    RETURN false;
  END IF;

  IF NOT (
    cfg ? 'programName' AND jsonb_typeof(cfg->'programName') = 'string' AND
    cfg ? 'offerTitle' AND jsonb_typeof(cfg->'offerTitle') = 'string' AND
    cfg ? 'rewardTitle' AND jsonb_typeof(cfg->'rewardTitle') = 'string' AND
    cfg ? 'rewardDescription' AND jsonb_typeof(cfg->'rewardDescription') = 'string' AND
    cfg ? 'requiredVisits' AND jsonb_typeof(cfg->'requiredVisits') = 'number' AND
    cfg ? 'stampsPerVisit' AND jsonb_typeof(cfg->'stampsPerVisit') = 'number'
  ) THEN
    RETURN false;
  END IF;

  IF length(trim(cfg->>'programName')) = 0
     OR length(trim(cfg->>'rewardTitle')) = 0
     OR length(trim(cfg->>'rewardDescription')) = 0 THEN
    RETURN false;
  END IF;

  v_required := (cfg->>'requiredVisits')::integer;
  v_per_visit := (cfg->>'stampsPerVisit')::integer;

  IF v_required < 2 OR v_required > 30 THEN
    RETURN false;
  END IF;

  IF v_per_visit < 1 OR v_per_visit > 10 THEN
    RETURN false;
  END IF;

  RETURN true;
EXCEPTION
  WHEN others THEN
    RETURN false;
END;
$$;

-- 3. Immutable ledger enforcement trigger
CREATE OR REPLACE FUNCTION public.prevent_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Table % is append-only and cannot be modified or deleted', TG_TABLE_NAME
    USING ERRCODE = '42501';
END;
$$;

-- 4. Core Tables

-- 4.1 profiles
CREATE TABLE public.profiles (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text,
  full_name text,
  avatar_url text,
  preferred_locale text NOT NULL DEFAULT 'en' CHECK (preferred_locale IN ('en', 'ar')),
  platform_role text NOT NULL DEFAULT 'USER' CHECK (platform_role IN ('USER', 'PLATFORM_ADMIN')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 4.2 organizations
CREATE TABLE public.organizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 2 AND 120),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  category text NOT NULL CHECK (category IN (
    'coffee_shop', 'restaurant', 'bakery', 'barbershop',
    'beauty_salon', 'car_wash', 'gym', 'retail_store', 'other'
  )),
  logo_url text,
  logo_storage_path text,
  address text,
  phone_e164 text,
  preferred_language text NOT NULL DEFAULT 'en' CHECK (preferred_language IN ('en', 'ar')),
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'SUSPENDED')),
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_organizations_updated_at
  BEFORE UPDATE ON public.organizations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 4.3 branches
CREATE TABLE public.branches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 120),
  address text,
  phone_e164 text,
  is_default boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, organization_id)
);

CREATE INDEX idx_branches_org ON public.branches (organization_id);

CREATE TRIGGER trg_branches_updated_at
  BEFORE UPDATE ON public.branches
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 4.4 organization_memberships
CREATE TABLE public.organization_memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('OWNER', 'STAFF')),
  default_branch_id uuid,
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'SUSPENDED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, user_id),
  UNIQUE (id, organization_id),
  FOREIGN KEY (default_branch_id, organization_id)
    REFERENCES public.branches(id, organization_id) ON DELETE SET NULL
);

CREATE INDEX idx_memberships_user ON public.organization_memberships (user_id, status);
CREATE INDEX idx_memberships_org ON public.organization_memberships (organization_id, role, status);

CREATE TRIGGER trg_memberships_updated_at
  BEFORE UPDATE ON public.organization_memberships
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 4.5 staff_invitations (supports secure invite token acceptance for staff onboarding)
CREATE TABLE public.staff_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  branch_id uuid,
  email text NOT NULL,
  role text NOT NULL DEFAULT 'STAFF' CHECK (role IN ('STAFF')),
  token_digest text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'ACCEPTED', 'REVOKED', 'EXPIRED')),
  invited_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  accepted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  expires_at timestamptz NOT NULL,
  accepted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (branch_id, organization_id)
    REFERENCES public.branches(id, organization_id) ON DELETE SET NULL
);

CREATE INDEX idx_staff_invitations_org ON public.staff_invitations (organization_id, status);
CREATE INDEX idx_staff_invitations_email ON public.staff_invitations (lower(email), status);

CREATE TRIGGER trg_staff_invitations_updated_at
  BEFORE UPDATE ON public.staff_invitations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 4.6 card_templates
CREATE TABLE public.card_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  name_ar text NOT NULL,
  category text NOT NULL CHECK (category IN (
    'coffee_shop', 'restaurant', 'bakery', 'barbershop',
    'beauty_salon', 'car_wash', 'gym', 'retail_store', 'other'
  )),
  description text NOT NULL,
  description_ar text NOT NULL,
  is_system boolean NOT NULL DEFAULT true,
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  default_design_config jsonb NOT NULL CHECK (public.validate_design_config(default_design_config)),
  default_offer_config jsonb NOT NULL CHECK (public.validate_offer_config(default_offer_config)),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_card_templates_category ON public.card_templates (category, is_active, sort_order);

CREATE TRIGGER trg_card_templates_updated_at
  BEFORE UPDATE ON public.card_templates
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 4.7 loyalty_programs
CREATE TABLE public.loyalty_programs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  template_id uuid REFERENCES public.card_templates(id) ON DELETE SET NULL,
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 120),
  status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'PUBLISHED', 'PAUSED', 'ARCHIVED')),
  draft_design_config jsonb NOT NULL CHECK (public.validate_design_config(draft_design_config)),
  draft_offer_config jsonb NOT NULL CHECK (public.validate_offer_config(draft_offer_config)),
  active_version_id uuid,
  public_slug text UNIQUE CHECK (public_slug IS NULL OR public_slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  published_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, organization_id)
);

CREATE INDEX idx_loyalty_programs_org ON public.loyalty_programs (organization_id, status) WHERE deleted_at IS NULL;

CREATE TRIGGER trg_loyalty_programs_updated_at
  BEFORE UPDATE ON public.loyalty_programs
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 4.8 program_versions
CREATE TABLE public.program_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  program_id uuid NOT NULL,
  version_number integer NOT NULL CHECK (version_number >= 1),
  design_config jsonb NOT NULL CHECK (public.validate_design_config(design_config)),
  offer_config jsonb NOT NULL CHECK (public.validate_offer_config(offer_config)),
  program_name text NOT NULL,
  offer_title text NOT NULL,
  reward_title text NOT NULL,
  reward_description text NOT NULL,
  required_stamps integer NOT NULL CHECK (required_stamps BETWEEN 2 AND 30),
  stamps_per_visit integer NOT NULL DEFAULT 1 CHECK (stamps_per_visit BETWEEN 1 AND 10),
  minimum_purchase_amount numeric(10, 2) CHECK (minimum_purchase_amount IS NULL OR minimum_purchase_amount >= 0),
  terms_and_conditions text NOT NULL DEFAULT '',
  reward_expiration_days integer CHECK (reward_expiration_days IS NULL OR reward_expiration_days BETWEEN 1 AND 3650),
  welcome_stamp boolean NOT NULL DEFAULT false,
  rules_hash text NOT NULL,
  published_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, organization_id),
  UNIQUE (program_id, version_number),
  FOREIGN KEY (program_id, organization_id)
    REFERENCES public.loyalty_programs(id, organization_id) ON DELETE CASCADE
);

ALTER TABLE public.loyalty_programs
  ADD CONSTRAINT fk_loyalty_programs_active_version
  FOREIGN KEY (active_version_id, organization_id)
  REFERENCES public.program_versions(id, organization_id)
  ON DELETE SET NULL;

CREATE INDEX idx_program_versions_program ON public.program_versions (program_id, version_number DESC);

-- 4.9 join_links
CREATE TABLE public.join_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  program_id uuid NOT NULL,
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  is_active boolean NOT NULL DEFAULT true,
  scan_count bigint NOT NULL DEFAULT 0 CHECK (scan_count >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, organization_id),
  UNIQUE (program_id, organization_id),
  FOREIGN KEY (program_id, organization_id)
    REFERENCES public.loyalty_programs(id, organization_id) ON DELETE CASCADE
);

CREATE INDEX idx_join_links_slug ON public.join_links (slug) WHERE is_active = true;

CREATE TRIGGER trg_join_links_updated_at
  BEFORE UPDATE ON public.join_links
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 4.10 customers
CREATE TABLE public.customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  first_name text NOT NULL CHECK (length(trim(first_name)) BETWEEN 1 AND 80),
  last_name text,
  phone_e164 text NOT NULL,
  phone_masked text NOT NULL,
  phone_verified boolean NOT NULL DEFAULT false,
  privacy_consent_at timestamptz NOT NULL,
  marketing_consent boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'ANONYMIZED', 'BLOCKED')),
  anonymized_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, organization_id)
);

CREATE UNIQUE INDEX uq_customers_org_phone_active
  ON public.customers (organization_id, phone_e164)
  WHERE status <> 'ANONYMIZED' AND deleted_at IS NULL;

CREATE INDEX idx_customers_org_lookup
  ON public.customers (organization_id, status, created_at DESC);

CREATE INDEX idx_customers_org_name
  ON public.customers (organization_id, lower(first_name), lower(COALESCE(last_name, '')));

CREATE TRIGGER trg_customers_updated_at
  BEFORE UPDATE ON public.customers
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 4.11 loyalty_accounts
CREATE TABLE public.loyalty_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL,
  program_id uuid NOT NULL,
  program_version_id uuid NOT NULL,
  current_stamps integer NOT NULL DEFAULT 0 CHECK (current_stamps >= 0),
  lifetime_stamps integer NOT NULL DEFAULT 0 CHECK (lifetime_stamps >= 0),
  total_visits integer NOT NULL DEFAULT 0 CHECK (total_visits >= 0),
  last_visit_at timestamptz,
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'SUSPENDED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, organization_id),
  UNIQUE (organization_id, customer_id, program_id),
  FOREIGN KEY (customer_id, organization_id)
    REFERENCES public.customers(id, organization_id) ON DELETE CASCADE,
  FOREIGN KEY (program_id, organization_id)
    REFERENCES public.loyalty_programs(id, organization_id) ON DELETE CASCADE,
  FOREIGN KEY (program_version_id, organization_id)
    REFERENCES public.program_versions(id, organization_id)
);

CREATE INDEX idx_loyalty_accounts_org ON public.loyalty_accounts (organization_id, program_id, last_visit_at DESC);
CREATE INDEX idx_loyalty_accounts_customer ON public.loyalty_accounts (customer_id);

CREATE TRIGGER trg_loyalty_accounts_updated_at
  BEFORE UPDATE ON public.loyalty_accounts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 4.12 digital_cards
CREATE TABLE public.digital_cards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  loyalty_account_id uuid NOT NULL,
  channel text NOT NULL DEFAULT 'WEB' CHECK (channel IN ('WEB', 'APPLE_WALLET', 'GOOGLE_WALLET')),
  access_token_digest text NOT NULL UNIQUE,
  scan_token_digest text NOT NULL UNIQUE,
  card_code text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'REVOKED')),
  channel_metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  last_viewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, organization_id),
  FOREIGN KEY (loyalty_account_id, organization_id)
    REFERENCES public.loyalty_accounts(id, organization_id) ON DELETE CASCADE
);

CREATE INDEX idx_digital_cards_account ON public.digital_cards (loyalty_account_id, channel, status);

CREATE TRIGGER trg_digital_cards_updated_at
  BEFORE UPDATE ON public.digital_cards
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 4.13 loyalty_events (append-only idempotent transactional event log)
CREATE TABLE public.loyalty_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  loyalty_account_id uuid NOT NULL,
  program_version_id uuid NOT NULL,
  branch_id uuid,
  actor_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  event_type text NOT NULL CHECK (event_type IN ('ENROLL', 'VISIT_STAMP', 'REWARD_EARNED', 'REWARD_REDEEMED', 'ADJUSTMENT')),
  idempotency_key text NOT NULL CHECK (length(trim(idempotency_key)) BETWEEN 8 AND 160),
  request_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  result_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, organization_id),
  UNIQUE (organization_id, idempotency_key),
  FOREIGN KEY (loyalty_account_id, organization_id)
    REFERENCES public.loyalty_accounts(id, organization_id) ON DELETE CASCADE,
  FOREIGN KEY (program_version_id, organization_id)
    REFERENCES public.program_versions(id, organization_id),
  FOREIGN KEY (branch_id, organization_id)
    REFERENCES public.branches(id, organization_id) ON DELETE SET NULL
);

CREATE INDEX idx_loyalty_events_account_time ON public.loyalty_events (organization_id, loyalty_account_id, created_at DESC);

CREATE TRIGGER trg_loyalty_events_immutable
  BEFORE UPDATE OR DELETE ON public.loyalty_events
  FOR EACH ROW EXECUTE FUNCTION public.prevent_mutation();

-- 4.14 loyalty_ledger (append-only immutable ledger)
CREATE TABLE public.loyalty_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  loyalty_account_id uuid NOT NULL,
  event_id uuid NOT NULL,
  branch_id uuid,
  actor_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  entry_type text NOT NULL CHECK (entry_type IN (
    'WELCOME_STAMP', 'VISIT_STAMP', 'CYCLE_RESET',
    'REWARD_ISSUED', 'REWARD_REDEEMED', 'ADJUSTMENT'
  )),
  stamps_delta integer NOT NULL,
  balance_after integer NOT NULL CHECK (balance_after >= 0),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (loyalty_account_id, organization_id)
    REFERENCES public.loyalty_accounts(id, organization_id) ON DELETE CASCADE,
  FOREIGN KEY (event_id, organization_id)
    REFERENCES public.loyalty_events(id, organization_id) ON DELETE CASCADE,
  FOREIGN KEY (branch_id, organization_id)
    REFERENCES public.branches(id, organization_id) ON DELETE SET NULL
);

CREATE INDEX idx_loyalty_ledger_org_time ON public.loyalty_ledger (organization_id, created_at DESC);
CREATE INDEX idx_loyalty_ledger_account_time ON public.loyalty_ledger (loyalty_account_id, created_at DESC);

CREATE TRIGGER trg_loyalty_ledger_immutable
  BEFORE UPDATE OR DELETE ON public.loyalty_ledger
  FOR EACH ROW EXECUTE FUNCTION public.prevent_mutation();

-- 4.15 rewards
CREATE TABLE public.rewards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  loyalty_account_id uuid NOT NULL,
  customer_id uuid NOT NULL,
  program_id uuid NOT NULL,
  program_version_id uuid NOT NULL,
  issued_by_event_id uuid NOT NULL,
  redeemed_by_event_id uuid,
  reward_title text NOT NULL,
  reward_description text NOT NULL,
  status text NOT NULL DEFAULT 'AVAILABLE' CHECK (status IN ('AVAILABLE', 'REDEEMED', 'EXPIRED', 'VOIDED')),
  earned_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  redeemed_at timestamptz,
  redeemed_by_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  redeemed_branch_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, organization_id),
  FOREIGN KEY (loyalty_account_id, organization_id)
    REFERENCES public.loyalty_accounts(id, organization_id) ON DELETE CASCADE,
  FOREIGN KEY (customer_id, organization_id)
    REFERENCES public.customers(id, organization_id) ON DELETE CASCADE,
  FOREIGN KEY (program_id, organization_id)
    REFERENCES public.loyalty_programs(id, organization_id) ON DELETE CASCADE,
  FOREIGN KEY (program_version_id, organization_id)
    REFERENCES public.program_versions(id, organization_id),
  FOREIGN KEY (issued_by_event_id, organization_id)
    REFERENCES public.loyalty_events(id, organization_id),
  FOREIGN KEY (redeemed_by_event_id, organization_id)
    REFERENCES public.loyalty_events(id, organization_id),
  FOREIGN KEY (redeemed_branch_id, organization_id)
    REFERENCES public.branches(id, organization_id) ON DELETE SET NULL
);

CREATE INDEX idx_rewards_org_status ON public.rewards (organization_id, status, earned_at DESC);
CREATE INDEX idx_rewards_account_status ON public.rewards (loyalty_account_id, status);

CREATE TRIGGER trg_rewards_updated_at
  BEFORE UPDATE ON public.rewards
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 4.16 subscriptions
CREATE TABLE public.subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL UNIQUE REFERENCES public.organizations(id) ON DELETE CASCADE,
  plan_code text NOT NULL DEFAULT 'starter_trial',
  status text NOT NULL DEFAULT 'TRIAL' CHECK (status IN ('TRIAL', 'ACTIVE', 'EXPIRED', 'SUSPENDED')),
  trial_starts_at timestamptz NOT NULL DEFAULT now(),
  trial_ends_at timestamptz NOT NULL DEFAULT (now() + interval '14 days'),
  current_period_starts_at timestamptz,
  current_period_ends_at timestamptz,
  billing_provider text,
  external_customer_ref text,
  external_subscription_ref text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_subscriptions_updated_at
  BEFORE UPDATE ON public.subscriptions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 4.17 consent_records
CREATE TABLE public.consent_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL,
  consent_type text NOT NULL CHECK (consent_type IN ('PRIVACY', 'MARKETING')),
  granted boolean NOT NULL,
  policy_version text NOT NULL DEFAULT 'v1',
  source text NOT NULL DEFAULT 'WEB_ENROLLMENT',
  ip_hash text,
  user_agent_hash text,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (customer_id, organization_id)
    REFERENCES public.customers(id, organization_id) ON DELETE CASCADE
);

CREATE INDEX idx_consent_records_customer ON public.consent_records (organization_id, customer_id, created_at DESC);

-- 4.18 rate_limit_buckets
CREATE TABLE public.rate_limit_buckets (
  bucket_key text PRIMARY KEY,
  window_start timestamptz NOT NULL DEFAULT now(),
  request_count integer NOT NULL DEFAULT 1 CHECK (request_count >= 1),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 4.19 audit_logs (never store PII here)
CREATE TABLE public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid REFERENCES public.organizations(id) ON DELETE SET NULL,
  actor_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  actor_role text NOT NULL,
  action text NOT NULL,
  target_type text NOT NULL,
  target_id uuid,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_audit_logs_org_time ON public.audit_logs (organization_id, created_at DESC);
CREATE INDEX idx_audit_logs_actor_time ON public.audit_logs (actor_user_id, created_at DESC);
