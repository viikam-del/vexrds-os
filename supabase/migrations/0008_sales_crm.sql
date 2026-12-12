-- Migration 0008: Sales CRM (Leads, Opportunities, Interactions, Follow-ups)

CREATE TABLE public.leads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  lead_code TEXT NOT NULL,
  lead_name TEXT NOT NULL,
  business_name TEXT,
  contact_person TEXT,
  phone TEXT,
  email TEXT,
  address TEXT,
  city TEXT,
  location_label TEXT,
  business_category TEXT,
  product_interest TEXT,
  requirements TEXT,
  estimated_value NUMERIC(14, 2),
  source_code TEXT NOT NULL DEFAULT 'manual',
  priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
  assigned_to UUID NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
  status_code TEXT NOT NULL DEFAULT 'new' CHECK (
    status_code IN ('new', 'contacted', 'qualified', 'converted', 'archived')
  ),
  next_followup_at TIMESTAMPTZ,
  notes TEXT,
  converted_customer_id UUID REFERENCES public.customers(id) ON DELETE SET NULL,
  converted_at TIMESTAMPTZ,
  created_by UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  deleted_at TIMESTAMPTZ,
  CONSTRAINT uq_leads_company_code UNIQUE (company_id, lead_code)
);

CREATE INDEX idx_leads_company_status ON public.leads(company_id, status_code) WHERE deleted_at IS NULL;
CREATE INDEX idx_leads_assigned_to ON public.leads(assigned_to) WHERE deleted_at IS NULL;
CREATE INDEX idx_leads_converted_customer ON public.leads(converted_customer_id) WHERE converted_customer_id IS NOT NULL;
CREATE INDEX idx_leads_created_by ON public.leads(created_by);
CREATE INDEX idx_leads_updated_by ON public.leads(updated_by);

CREATE TRIGGER trg_leads_updated_at
  BEFORE UPDATE ON public.leads
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

CREATE TABLE public.lead_supporters (
  lead_id UUID NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  PRIMARY KEY (lead_id, employee_id)
);

CREATE INDEX idx_lead_supporters_emp ON public.lead_supporters(employee_id);

CREATE TABLE public.sales_opportunities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  opportunity_code TEXT NOT NULL,
  title TEXT NOT NULL,
  customer_id UUID REFERENCES public.customers(id) ON DELETE SET NULL,
  lead_id UUID REFERENCES public.leads(id) ON DELETE SET NULL,
  stage_code TEXT NOT NULL DEFAULT 'new_lead',
  estimated_value NUMERIC(14, 2) NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'INR',
  probability SMALLINT NOT NULL DEFAULT 20 CHECK (probability BETWEEN 0 AND 100),
  priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
  owner_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
  next_action TEXT,
  next_action_due_at TIMESTAMPTZ,
  no_further_action_reason TEXT,
  expected_close_date DATE,
  won_at TIMESTAMPTZ,
  lost_at TIMESTAMPTZ,
  lost_reason TEXT,
  notes TEXT,
  created_by UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  deleted_at TIMESTAMPTZ,
  CONSTRAINT uq_opportunities_company_code UNIQUE (company_id, opportunity_code),
  CONSTRAINT chk_opportunity_next_action CHECK (
    stage_code IN ('won', 'lost')
    OR coalesce(length(trim(next_action)), 0) > 0
    OR coalesce(length(trim(no_further_action_reason)), 0) > 0
  )
);

CREATE INDEX idx_opportunities_company_stage ON public.sales_opportunities(company_id, stage_code) WHERE deleted_at IS NULL;
CREATE INDEX idx_opportunities_owner ON public.sales_opportunities(owner_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_opportunities_customer ON public.sales_opportunities(customer_id) WHERE customer_id IS NOT NULL AND deleted_at IS NULL;
CREATE INDEX idx_opportunities_lead ON public.sales_opportunities(lead_id) WHERE lead_id IS NOT NULL;
CREATE INDEX idx_opportunities_created_by ON public.sales_opportunities(created_by);
CREATE INDEX idx_opportunities_updated_by ON public.sales_opportunities(updated_by);

CREATE TRIGGER trg_sales_opportunities_updated_at
  BEFORE UPDATE ON public.sales_opportunities
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

CREATE TABLE public.opportunity_supporters (
  opportunity_id UUID NOT NULL REFERENCES public.sales_opportunities(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  PRIMARY KEY (opportunity_id, employee_id)
);

CREATE INDEX idx_opportunity_supporters_emp ON public.opportunity_supporters(employee_id);

-- Link calendar_events.opportunity_id to sales_opportunities
ALTER TABLE public.calendar_events
  ADD CONSTRAINT fk_calendar_events_opportunity
  FOREIGN KEY (opportunity_id) REFERENCES public.sales_opportunities(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_calendar_events_opportunity ON public.calendar_events(opportunity_id)
  WHERE opportunity_id IS NOT NULL;

CREATE TABLE public.customer_interactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  customer_id UUID REFERENCES public.customers(id) ON DELETE CASCADE,
  lead_id UUID REFERENCES public.leads(id) ON DELETE CASCADE,
  opportunity_id UUID REFERENCES public.sales_opportunities(id) ON DELETE CASCADE,
  interaction_type TEXT NOT NULL CHECK (
    interaction_type IN ('call', 'meeting', 'visit', 'demo', 'discussion', 'note', 'status_change')
  ),
  summary TEXT NOT NULL,
  details TEXT,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_interactions_customer ON public.customer_interactions(company_id, customer_id, occurred_at DESC)
  WHERE customer_id IS NOT NULL;
CREATE INDEX idx_interactions_lead ON public.customer_interactions(company_id, lead_id, occurred_at DESC)
  WHERE lead_id IS NOT NULL;
CREATE INDEX idx_interactions_opportunity ON public.customer_interactions(company_id, opportunity_id, occurred_at DESC)
  WHERE opportunity_id IS NOT NULL;
CREATE INDEX idx_interactions_employee ON public.customer_interactions(employee_id, occurred_at DESC);

CREATE TABLE public.follow_ups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  customer_id UUID REFERENCES public.customers(id) ON DELETE SET NULL,
  lead_id UUID REFERENCES public.leads(id) ON DELETE SET NULL,
  opportunity_id UUID REFERENCES public.sales_opportunities(id) ON DELETE SET NULL,
  assigned_to UUID NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
  due_at TIMESTAMPTZ NOT NULL,
  reminder_at TIMESTAMPTZ,
  priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed', 'cancelled')),
  completed_at TIMESTAMPTZ,
  created_by UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  deleted_at TIMESTAMPTZ
);

CREATE INDEX idx_follow_ups_due ON public.follow_ups(company_id, status, due_at) WHERE deleted_at IS NULL;
CREATE INDEX idx_follow_ups_assigned ON public.follow_ups(assigned_to, status, due_at) WHERE deleted_at IS NULL;
CREATE INDEX idx_follow_ups_customer ON public.follow_ups(customer_id) WHERE customer_id IS NOT NULL;
CREATE INDEX idx_follow_ups_lead ON public.follow_ups(lead_id) WHERE lead_id IS NOT NULL;
CREATE INDEX idx_follow_ups_opportunity ON public.follow_ups(opportunity_id) WHERE opportunity_id IS NOT NULL;
CREATE INDEX idx_follow_ups_created_by ON public.follow_ups(created_by);
CREATE INDEX idx_follow_ups_updated_by ON public.follow_ups(updated_by);

CREATE TRIGGER trg_follow_ups_updated_at
  BEFORE UPDATE ON public.follow_ups
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

CREATE TABLE public.follow_up_supporters (
  follow_up_id UUID NOT NULL REFERENCES public.follow_ups(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  PRIMARY KEY (follow_up_id, employee_id)
);

CREATE INDEX idx_follow_up_supporters_emp ON public.follow_up_supporters(employee_id);

-- =============================================================================
-- Row-Level Security
-- =============================================================================

ALTER TABLE public.leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lead_supporters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_opportunities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.opportunity_supporters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_interactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.follow_ups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.follow_up_supporters ENABLE ROW LEVEL SECURITY;

-- leads
CREATE POLICY "leads_select_permitted" ON public.leads FOR SELECT TO authenticated
  USING (company_id = private.current_company_id() AND deleted_at IS NULL AND private.has_permission('crm', 'view'));
CREATE POLICY "leads_insert_permitted" ON public.leads FOR INSERT TO authenticated
  WITH CHECK (company_id = private.current_company_id() AND private.has_permission('crm', 'create'));
CREATE POLICY "leads_update_permitted" ON public.leads FOR UPDATE TO authenticated
  USING (company_id = private.current_company_id() AND (private.has_permission('crm', 'edit') OR assigned_to = private.current_employee_id()))
  WITH CHECK (company_id = private.current_company_id() AND (private.has_permission('crm', 'edit') OR assigned_to = private.current_employee_id()));

CREATE POLICY "lead_supporters_select_company" ON public.lead_supporters FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.leads l WHERE l.id = lead_id AND l.company_id = private.current_company_id() AND l.deleted_at IS NULL));
CREATE POLICY "lead_supporters_insert_permitted" ON public.lead_supporters FOR INSERT TO authenticated
  WITH CHECK (private.has_permission('crm', 'create') AND EXISTS (SELECT 1 FROM public.leads l WHERE l.id = lead_id AND l.company_id = private.current_company_id()));
CREATE POLICY "lead_supporters_delete_permitted" ON public.lead_supporters FOR DELETE TO authenticated
  USING (private.has_permission('crm', 'edit') AND EXISTS (SELECT 1 FROM public.leads l WHERE l.id = lead_id AND l.company_id = private.current_company_id()));

-- sales_opportunities
CREATE POLICY "opportunities_select_permitted" ON public.sales_opportunities FOR SELECT TO authenticated
  USING (company_id = private.current_company_id() AND deleted_at IS NULL AND private.has_permission('crm', 'view'));
CREATE POLICY "opportunities_insert_permitted" ON public.sales_opportunities FOR INSERT TO authenticated
  WITH CHECK (company_id = private.current_company_id() AND private.has_permission('crm', 'create'));
CREATE POLICY "opportunities_update_permitted" ON public.sales_opportunities FOR UPDATE TO authenticated
  USING (company_id = private.current_company_id() AND (private.has_permission('crm', 'edit') OR owner_id = private.current_employee_id()))
  WITH CHECK (company_id = private.current_company_id() AND (private.has_permission('crm', 'edit') OR owner_id = private.current_employee_id()));

CREATE POLICY "opportunity_supporters_select_company" ON public.opportunity_supporters FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.sales_opportunities o WHERE o.id = opportunity_id AND o.company_id = private.current_company_id() AND o.deleted_at IS NULL));
CREATE POLICY "opportunity_supporters_insert_permitted" ON public.opportunity_supporters FOR INSERT TO authenticated
  WITH CHECK (private.has_permission('crm', 'create') AND EXISTS (SELECT 1 FROM public.sales_opportunities o WHERE o.id = opportunity_id AND o.company_id = private.current_company_id()));
CREATE POLICY "opportunity_supporters_delete_permitted" ON public.opportunity_supporters FOR DELETE TO authenticated
  USING (private.has_permission('crm', 'edit') AND EXISTS (SELECT 1 FROM public.sales_opportunities o WHERE o.id = opportunity_id AND o.company_id = private.current_company_id()));

-- customer_interactions
CREATE POLICY "interactions_select_permitted" ON public.customer_interactions FOR SELECT TO authenticated
  USING (
    company_id = private.current_company_id()
    AND (private.has_permission('crm', 'view') OR private.has_permission('customers', 'view'))
  );
CREATE POLICY "interactions_insert_permitted" ON public.customer_interactions FOR INSERT TO authenticated
  WITH CHECK (
    company_id = private.current_company_id()
    AND employee_id = private.current_employee_id()
    AND (private.has_permission('crm', 'create') OR private.has_permission('customers', 'edit'))
  );

-- follow_ups
CREATE POLICY "follow_ups_select_permitted" ON public.follow_ups FOR SELECT TO authenticated
  USING (company_id = private.current_company_id() AND deleted_at IS NULL AND private.has_permission('crm', 'view'));
CREATE POLICY "follow_ups_insert_permitted" ON public.follow_ups FOR INSERT TO authenticated
  WITH CHECK (company_id = private.current_company_id() AND private.has_permission('crm', 'create'));
CREATE POLICY "follow_ups_update_permitted" ON public.follow_ups FOR UPDATE TO authenticated
  USING (company_id = private.current_company_id() AND (private.has_permission('crm', 'edit') OR assigned_to = private.current_employee_id()))
  WITH CHECK (company_id = private.current_company_id() AND (private.has_permission('crm', 'edit') OR assigned_to = private.current_employee_id()));

CREATE POLICY "follow_up_supporters_select_company" ON public.follow_up_supporters FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.follow_ups f WHERE f.id = follow_up_id AND f.company_id = private.current_company_id() AND f.deleted_at IS NULL));
CREATE POLICY "follow_up_supporters_insert_permitted" ON public.follow_up_supporters FOR INSERT TO authenticated
  WITH CHECK (private.has_permission('crm', 'create') AND EXISTS (SELECT 1 FROM public.follow_ups f WHERE f.id = follow_up_id AND f.company_id = private.current_company_id()));
CREATE POLICY "follow_up_supporters_delete_permitted" ON public.follow_up_supporters FOR DELETE TO authenticated
  USING (private.has_permission('crm', 'edit') AND EXISTS (SELECT 1 FROM public.follow_ups f WHERE f.id = follow_up_id AND f.company_id = private.current_company_id()));
