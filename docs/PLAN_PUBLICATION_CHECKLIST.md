# RECALL — Plan Publication Checklist

Before changing any plan from `DRAFT` to `PUBLISHED` in `/admin/plans`:

- [ ] All advertised features on the plan are classified `IMPLEMENTED AND VERIFIED` in `docs/PLAN_FEATURE_MATRIX.md`.
- [ ] Migrations `0012`–`0016` are applied to the target Supabase instance.
- [ ] Price in EGP and `service_limits` are verified in `public.plans`.
- [ ] `/pricing?preview=drafts` visually reviewed in both Arabic (`RTL`) and English (`LTR`) on mobile and desktop.
- [ ] For **Partner**: Founder has confirmed weekly human coaching capacity (`<= 30 min/mo` strategy + `<= 20 min` onboarding training per Partner merchant).
- [ ] Founder explicit sign-off recorded before clicking **Publish**.
