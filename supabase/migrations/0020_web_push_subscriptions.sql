-- Migration 0020: Web Push notification subscriptions for PWA mobile & desktop delivery

CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_used_at TIMESTAMPTZ,
  CONSTRAINT uq_push_subscriptions_employee_endpoint UNIQUE (employee_id, endpoint)
);

CREATE INDEX IF NOT EXISTS idx_push_subscriptions_company_employee
  ON public.push_subscriptions (company_id, employee_id);

CREATE TRIGGER trg_push_subscriptions_updated_at
  BEFORE UPDATE ON public.push_subscriptions
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "push_subscriptions_select_own" ON public.push_subscriptions
  FOR SELECT TO authenticated
  USING (
    company_id = private.current_company_id()
    AND employee_id = private.current_employee_id()
  );

CREATE POLICY "push_subscriptions_insert_own" ON public.push_subscriptions
  FOR INSERT TO authenticated
  WITH CHECK (
    company_id = private.current_company_id()
    AND employee_id = private.current_employee_id()
  );

CREATE POLICY "push_subscriptions_update_own" ON public.push_subscriptions
  FOR UPDATE TO authenticated
  USING (
    company_id = private.current_company_id()
    AND employee_id = private.current_employee_id()
  )
  WITH CHECK (
    company_id = private.current_company_id()
    AND employee_id = private.current_employee_id()
  );

CREATE POLICY "push_subscriptions_delete_own" ON public.push_subscriptions
  FOR DELETE TO authenticated
  USING (
    company_id = private.current_company_id()
    AND employee_id = private.current_employee_id()
  );
