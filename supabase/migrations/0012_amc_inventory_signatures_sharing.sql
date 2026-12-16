-- Migration 0012: AMC Contracts, Inventory Lite, Signatures, Recurring Calendar & Customer Share Portal

-- =============================================================================
-- 1. Inventory Lite columns on products
-- =============================================================================
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS stock_qty NUMERIC(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS reorder_level NUMERIC(12,2) NOT NULL DEFAULT 2,
  ADD COLUMN IF NOT EXISTS unit_of_measure TEXT NOT NULL DEFAULT 'pcs',
  ADD COLUMN IF NOT EXISTS unit_price NUMERIC(12,2) NOT NULL DEFAULT 0;

-- =============================================================================
-- 2. Touch Signature on service_visits & Recurrence metadata on calendar_events
-- =============================================================================
ALTER TABLE public.service_visits
  ADD COLUMN IF NOT EXISTS customer_signature_data_url TEXT;

ALTER TABLE public.calendar_events
  ADD COLUMN IF NOT EXISTS recurrence_rule TEXT NOT NULL DEFAULT 'none'
    CHECK (recurrence_rule IN ('none', 'weekly', 'monthly')),
  ADD COLUMN IF NOT EXISTS recurrence_group_id UUID;

CREATE INDEX IF NOT EXISTS idx_calendar_events_recurrence_group
  ON public.calendar_events(recurrence_group_id)
  WHERE recurrence_group_id IS NOT NULL;

-- =============================================================================
-- 3. AMC / Preventive Maintenance Contracts
-- =============================================================================
CREATE TABLE public.amc_contracts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  contract_number TEXT NOT NULL,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  machine_id UUID NOT NULL REFERENCES public.machine_instances(id) ON DELETE CASCADE,
  contract_type TEXT NOT NULL DEFAULT 'comprehensive' CHECK (
    contract_type IN ('comprehensive', 'non_comprehensive', 'pm_only')
  ),
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  pm_frequency_days INTEGER NOT NULL DEFAULT 90 CHECK (pm_frequency_days BETWEEN 15 AND 365),
  visits_included INTEGER NOT NULL DEFAULT 4 CHECK (visits_included >= 0),
  visits_used INTEGER NOT NULL DEFAULT 0 CHECK (visits_used >= 0),
  sla_response_hours INTEGER NOT NULL DEFAULT 24 CHECK (sla_response_hours >= 1),
  annual_value NUMERIC(12,2) NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active' CHECK (
    status IN ('active', 'expiring_soon', 'expired', 'cancelled')
  ),
  next_pm_due_date DATE,
  notes TEXT,
  created_by UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  deleted_at TIMESTAMPTZ,
  CONSTRAINT uq_amc_company_number UNIQUE (company_id, contract_number)
);

CREATE INDEX idx_amc_company_status ON public.amc_contracts(company_id, status, end_date) WHERE deleted_at IS NULL;
CREATE INDEX idx_amc_customer ON public.amc_contracts(customer_id);
CREATE INDEX idx_amc_machine ON public.amc_contracts(machine_id);
CREATE INDEX idx_amc_created_by ON public.amc_contracts(created_by);
CREATE INDEX idx_amc_updated_by ON public.amc_contracts(updated_by);

CREATE TRIGGER trg_amc_contracts_updated_at
  BEFORE UPDATE ON public.amc_contracts
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

ALTER TABLE public.amc_contracts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "amc_select_permitted" ON public.amc_contracts
  FOR SELECT TO authenticated
  USING (
    company_id = private.current_company_id()
    AND deleted_at IS NULL
    AND (
      private.has_permission('service', 'view')
      OR private.has_permission('customers', 'view')
      OR private.has_permission('analytics', 'view')
    )
  );

CREATE POLICY "amc_insert_permitted" ON public.amc_contracts
  FOR INSERT TO authenticated
  WITH CHECK (
    company_id = private.current_company_id()
    AND (private.has_permission('service', 'create') OR private.has_permission('service', 'edit'))
  );

CREATE POLICY "amc_update_permitted" ON public.amc_contracts
  FOR UPDATE TO authenticated
  USING (
    company_id = private.current_company_id()
    AND (private.has_permission('service', 'edit') OR private.has_permission('service', 'assign'))
  )
  WITH CHECK (
    company_id = private.current_company_id()
    AND (private.has_permission('service', 'edit') OR private.has_permission('service', 'assign'))
  );

-- =============================================================================
-- 4. External Customer Share Links & Safe Read-Only RPC
-- =============================================================================
CREATE TABLE public.customer_share_links (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  token TEXT NOT NULL UNIQUE,
  entity_type TEXT NOT NULL CHECK (entity_type IN ('service_visit_report', 'service_ticket')),
  entity_id UUID NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  view_count INTEGER NOT NULL DEFAULT 0,
  created_by UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_share_links_company_entity ON public.customer_share_links(company_id, entity_type, entity_id);
CREATE INDEX idx_share_links_created_by ON public.customer_share_links(created_by);

ALTER TABLE public.customer_share_links ENABLE ROW LEVEL SECURITY;

CREATE POLICY "share_links_select_company" ON public.customer_share_links
  FOR SELECT TO authenticated
  USING (
    company_id = private.current_company_id()
    AND (private.has_permission('service', 'view') OR private.has_permission('customers', 'view'))
  );

CREATE POLICY "share_links_insert_permitted" ON public.customer_share_links
  FOR INSERT TO authenticated
  WITH CHECK (
    company_id = private.current_company_id()
    AND (private.has_permission('service', 'edit') OR private.has_permission('service', 'view'))
  );

-- Helper for non-admin approval submitters to discover active company approvers safely
CREATE OR REPLACE FUNCTION public.list_company_approver_ids()
RETURNS UUID[]
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, private
AS $$
  SELECT COALESCE(array_agg(DISTINCT e.id), '{}'::uuid[])
  FROM public.employees e
  JOIN public.employee_roles er ON er.employee_id = e.id
  JOIN public.role_permissions rp ON rp.role_id = er.role_id
  JOIN public.permissions p ON p.id = rp.permission_id
  WHERE e.company_id = private.current_company_id()
    AND e.status = 'active'
    AND e.deleted_at IS NULL
    AND p.module = 'admin'
    AND p.action = 'approve';
$$;

-- Safe token-gated reader for /share/[token] (omits internal_notes and PII beyond service report scope)
CREATE OR REPLACE FUNCTION public.get_shared_service_report(p_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_link public.customer_share_links%ROWTYPE;
  v_visit public.service_visits%ROWTYPE;
  v_ticket public.service_tickets%ROWTYPE;
  v_company public.companies%ROWTYPE;
  v_customer_name TEXT;
  v_machine_label TEXT;
  v_serial TEXT;
  v_engineer_name TEXT;
  v_parts JSONB;
  v_report public.service_reports%ROWTYPE;
BEGIN
  SELECT * INTO v_link
  FROM public.customer_share_links
  WHERE token = p_token AND expires_at > timezone('utc', now())
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  UPDATE public.customer_share_links
  SET view_count = view_count + 1
  WHERE id = v_link.id;

  SELECT * INTO v_company FROM public.companies WHERE id = v_link.company_id;

  IF v_link.entity_type = 'service_visit_report' THEN
    SELECT * INTO v_visit FROM public.service_visits WHERE id = v_link.entity_id;
    IF NOT FOUND THEN RETURN NULL; END IF;
    SELECT * INTO v_ticket FROM public.service_tickets WHERE id = v_visit.ticket_id;
  ELSE
    SELECT * INTO v_ticket FROM public.service_tickets WHERE id = v_link.entity_id;
    IF NOT FOUND THEN RETURN NULL; END IF;
    SELECT * INTO v_visit
    FROM public.service_visits
    WHERE ticket_id = v_ticket.id
    ORDER BY visit_number DESC
    LIMIT 1;
  END IF;

  SELECT business_name INTO v_customer_name FROM public.customers WHERE id = v_ticket.customer_id;
  SELECT COALESCE(NULLIF(trim(brand || ' ' || model_name), ''), machine_code), serial_number
    INTO v_machine_label, v_serial
  FROM public.machine_instances
  WHERE id = v_ticket.machine_id;

  SELECT full_name INTO v_engineer_name
  FROM public.employees
  WHERE id = COALESCE(v_visit.lead_engineer_id, v_ticket.primary_engineer_id);

  IF v_visit.id IS NOT NULL THEN
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'part_name', part_name,
      'part_number', part_number,
      'quantity', quantity
    )), '[]'::jsonb) INTO v_parts
    FROM public.visit_parts_used
    WHERE visit_id = v_visit.id;

    SELECT * INTO v_report
    FROM public.service_reports
    WHERE visit_id = v_visit.id
    ORDER BY generated_at DESC
    LIMIT 1;
  ELSE
    v_parts := '[]'::jsonb;
  END IF;

  RETURN jsonb_build_object(
    'companyName', v_company.name,
    'companyPhone', v_company.contact_phone,
    'companyEmail', v_company.contact_email,
    'ticketNumber', v_ticket.ticket_number,
    'serviceCategory', v_ticket.service_category_code,
    'status', v_ticket.status_code,
    'reportedAt', v_ticket.reported_at,
    'problemDescription', v_ticket.problem_description,
    'customerName', COALESCE(v_customer_name, 'Customer'),
    'machineLabel', COALESCE(v_machine_label, 'Printing Equipment'),
    'serialNumber', COALESCE(v_serial, v_ticket.machine_serial_snapshot, '—'),
    'engineerName', COALESCE(v_engineer_name, 'Assigned Engineer'),
    'visitNumber', COALESCE(v_visit.visit_number, 1),
    'visitStatus', COALESCE(v_visit.visit_status, v_ticket.status_code),
    'scheduledStartAt', v_visit.scheduled_start_at,
    'serviceEndAt', v_visit.service_end_at,
    'diagnosis', v_visit.diagnosis,
    'technicalFindings', v_visit.technical_findings,
    'workPerformed', v_visit.work_performed,
    'customerAcknowledgedBy', v_visit.customer_acknowledged_by,
    'customerConfirmed', COALESCE(v_visit.customer_confirmed, false),
    'customerSignatureDataUrl', v_visit.customer_signature_data_url,
    'reportNumber', v_report.report_number,
    'recommendations', v_report.recommendations,
    'partsUsed', v_parts,
    'expiresAt', v_link.expires_at
  );
END;
$$;
