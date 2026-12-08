-- ============================================================================
-- Migration 0007: Authoritative InstaPay Mobile Number Payment Configuration
-- Removes unverified placeholder IPA (recall.pay@instapay) and placeholder
-- recipient name (RECALL SaaS Payments). Standardizes on mobile number 01122380962.
-- ============================================================================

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
ON CONFLICT (key) DO UPDATE SET
  value = jsonb_build_object(
    'payment_method', 'INSTAPAY',
    'transfer_type', 'MOBILE_NUMBER',
    'recipient_phone', COALESCE(
      NULLIF(trim(COALESCE(public.platform_settings.value->>'recipient_phone', '')), ''),
      NULLIF(trim(COALESCE(public.platform_settings.value->>'wallet_phone', '')), ''),
      '01122380962'
    ),
    'recipient_ipa', CASE
      WHEN (public.platform_settings.value->>'instapay_handle') = 'recall.pay@instapay' THEN NULL
      ELSE NULLIF(trim(COALESCE(public.platform_settings.value->>'recipient_ipa', public.platform_settings.value->>'instapay_handle', '')), '')
    END,
    'ipa_enabled', COALESCE((public.platform_settings.value->>'ipa_enabled')::boolean, false),
    'recipient_name', CASE
      WHEN (public.platform_settings.value->>'recipient_name') = 'RECALL SaaS Payments' THEN NULL
      ELSE NULLIF(trim(COALESCE(public.platform_settings.value->>'recipient_name', '')), '')
    END,
    'enabled_payment_methods', COALESCE(public.platform_settings.value->'enabled_payment_methods', jsonb_build_array('INSTAPAY')),
    'bank_name', COALESCE(NULLIF(trim(COALESCE(public.platform_settings.value->>'bank_name', '')), ''), 'InstaPay Egypt'),
    'instructions_en', 'Open the InstaPay app, choose Send Money, and select Transfer to a Mobile Number linked to InstaPay. Enter 01122380962, verify the recipient name before transferring 300 EGP, then upload your transfer receipt screenshot.',
    'instructions_ar', 'افتح تطبيق إنستاباي، اختر إرسال نقود، ثم اختر التحويل إلى رقم موبايل مرتبط بإنستاباي. أدخل الرقم 01122380962، وتأكد من اسم المستلم الصحيح قبل تحويل مبلغ 300 جنيه، ثم ارفع صورة إيصال التحويل.'
  ),
  updated_at = now();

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

CREATE OR REPLACE FUNCTION public.get_public_instapay_config()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT public.get_public_billing_instructions();
$$;
