-- Migration 0011: Phase 7 Workflow Automation Rules & AI Assistant Logs

CREATE TABLE public.automation_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  rule_code TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  trigger_type TEXT NOT NULL CHECK (
    trigger_type IN (
      'repeat_machine_breakdown',
      'warranty_expiry_followup',
      'urgent_ticket_unassigned',
      'overdue_followup_digest'
    )
  ),
  threshold_days INTEGER NOT NULL DEFAULT 30,
  threshold_count INTEGER NOT NULL DEFAULT 2,
  is_active BOOLEAN NOT NULL DEFAULT true,
  last_run_at TIMESTAMPTZ,
  runs_count INTEGER NOT NULL DEFAULT 0,
  created_by UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_automation_rules_company_code UNIQUE (company_id, rule_code)
);

CREATE INDEX idx_automation_rules_company ON public.automation_rules(company_id, is_active);
CREATE INDEX idx_automation_rules_created_by ON public.automation_rules(created_by);
CREATE INDEX idx_automation_rules_updated_by ON public.automation_rules(updated_by);

CREATE TRIGGER trg_automation_rules_updated_at
  BEFORE UPDATE ON public.automation_rules
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

CREATE TABLE public.ai_interaction_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  mode TEXT NOT NULL CHECK (
    mode IN ('assistant_qa', 'business_card_ocr', 'voice_to_crm', 'predictive_summary')
  ),
  provider TEXT NOT NULL DEFAULT 'local-grounded',
  prompt_summary TEXT NOT NULL,
  citations JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_ai_logs_company_employee ON public.ai_interaction_logs(company_id, employee_id, created_at DESC);

-- Seed default automation rules for the bootstrapped company
INSERT INTO public.automation_rules (company_id, rule_code, name, description, trigger_type, threshold_days, threshold_count, is_active)
VALUES
  ('475bfb77-9255-4633-a312-977f9c30d399', 'AUTO-REPEAT-BREAKDOWN', 'Flag Repeat Machine Breakdowns', 'Detect machines with 2+ breakdown or repair tickets within 60 days and alert Engineering Lead.', 'repeat_machine_breakdown', 60, 2, true),
  ('475bfb77-9255-4633-a312-977f9c30d399', 'AUTO-WARRANTY-RENEWAL', 'Warranty Expiry Renewal Alert', 'Notify Relationship Manager and Management 30 days before customer machine warranty expires.', 'warranty_expiry_followup', 30, 1, true),
  ('475bfb77-9255-4633-a312-977f9c30d399', 'AUTO-URGENT-UNASSIGNED', 'Urgent Ticket Escalation', 'Alert Dispatchers & Head Engineer when an urgent ticket remains unassigned beyond threshold hours.', 'urgent_ticket_unassigned', 1, 1, true),
  ('475bfb77-9255-4633-a312-977f9c30d399', 'AUTO-OVERDUE-FOLLOWUPS', 'Overdue Sales Follow-up Digest', 'Create an actionable reminder when sales follow-ups exceed due date.', 'overdue_followup_digest', 1, 1, true)
ON CONFLICT (company_id, rule_code) DO NOTHING;

-- RLS
ALTER TABLE public.automation_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_interaction_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "automation_rules_select_company" ON public.automation_rules
  FOR SELECT TO authenticated
  USING (
    company_id = private.current_company_id()
    AND (private.has_permission('analytics', 'view') OR private.has_permission('admin', 'view'))
  );

CREATE POLICY "automation_rules_insert_admin" ON public.automation_rules
  FOR INSERT TO authenticated
  WITH CHECK (
    company_id = private.current_company_id()
    AND private.has_permission('admin', 'edit')
  );

CREATE POLICY "automation_rules_update_permitted" ON public.automation_rules
  FOR UPDATE TO authenticated
  USING (
    company_id = private.current_company_id()
    AND (private.has_permission('admin', 'edit') OR private.has_permission('analytics', 'export'))
  )
  WITH CHECK (
    company_id = private.current_company_id()
    AND (private.has_permission('admin', 'edit') OR private.has_permission('analytics', 'export'))
  );

CREATE POLICY "ai_logs_select_own_or_admin" ON public.ai_interaction_logs
  FOR SELECT TO authenticated
  USING (
    company_id = private.current_company_id()
    AND (
      employee_id = private.current_employee_id()
      OR private.has_permission('admin', 'audit_view')
    )
  );

CREATE POLICY "ai_logs_insert_own" ON public.ai_interaction_logs
  FOR INSERT TO authenticated
  WITH CHECK (
    company_id = private.current_company_id()
    AND employee_id = private.current_employee_id()
  );
