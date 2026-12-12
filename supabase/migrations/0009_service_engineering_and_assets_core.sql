-- Migration 0009: Asset Registry Core (Products & Machines) + Service & Engineering Management (FSM)

-- =============================================================================
-- 1. Core Products & Machine Registry tables (expanded with full UI in Phase 5)
-- =============================================================================

CREATE TABLE public.products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  sku TEXT NOT NULL,
  name TEXT NOT NULL,
  brand TEXT NOT NULL DEFAULT '',
  model TEXT NOT NULL DEFAULT '',
  category_code TEXT NOT NULL DEFAULT 'dtf_printers',
  product_type TEXT NOT NULL DEFAULT 'machine' CHECK (
    product_type IN ('machine', 'consumable', 'spare_part', 'accessory')
  ),
  description TEXT,
  specifications JSONB NOT NULL DEFAULT '{}'::jsonb,
  image_urls TEXT[] NOT NULL DEFAULT '{}',
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_by UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  deleted_at TIMESTAMPTZ,
  CONSTRAINT uq_products_company_sku UNIQUE (company_id, sku)
);

CREATE INDEX idx_products_company_type ON public.products(company_id, product_type, category_code) WHERE deleted_at IS NULL;
CREATE INDEX idx_products_created_by ON public.products(created_by);
CREATE INDEX idx_products_updated_by ON public.products(updated_by);

CREATE TRIGGER trg_products_updated_at
  BEFORE UPDATE ON public.products
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

CREATE TABLE public.machine_instances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  machine_code TEXT NOT NULL,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  customer_location_id UUID REFERENCES public.customer_locations(id) ON DELETE SET NULL,
  product_id UUID REFERENCES public.products(id) ON DELETE SET NULL,
  brand TEXT NOT NULL DEFAULT '',
  model_name TEXT NOT NULL,
  serial_number TEXT,
  purchase_date DATE,
  installation_date DATE,
  warranty_start_date DATE,
  warranty_end_date DATE,
  installation_engineer_id UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  operational_status TEXT NOT NULL DEFAULT 'active' CHECK (
    operational_status IN ('pending_install', 'active', 'under_repair', 'decommissioned')
  ),
  notes TEXT,
  created_by UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  deleted_at TIMESTAMPTZ,
  CONSTRAINT uq_machines_company_code UNIQUE (company_id, machine_code)
);

CREATE UNIQUE INDEX uq_machines_company_serial ON public.machine_instances(company_id, serial_number)
  WHERE serial_number IS NOT NULL AND deleted_at IS NULL;
CREATE INDEX idx_machines_customer ON public.machine_instances(company_id, customer_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_machines_location ON public.machine_instances(customer_location_id);
CREATE INDEX idx_machines_product ON public.machine_instances(product_id);
CREATE INDEX idx_machines_install_eng ON public.machine_instances(installation_engineer_id);
CREATE INDEX idx_machines_created_by ON public.machine_instances(created_by);
CREATE INDEX idx_machines_updated_by ON public.machine_instances(updated_by);

CREATE TRIGGER trg_machine_instances_updated_at
  BEFORE UPDATE ON public.machine_instances
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

-- =============================================================================
-- 2. Service Tickets, Visits, Assignments, Parts & Service Reports
-- =============================================================================

CREATE TABLE public.service_tickets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  ticket_number TEXT NOT NULL,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  contact_id UUID REFERENCES public.customer_contacts(id) ON DELETE SET NULL,
  location_id UUID REFERENCES public.customer_locations(id) ON DELETE SET NULL,
  machine_id UUID REFERENCES public.machine_instances(id) ON DELETE SET NULL,
  machine_serial_snapshot TEXT,
  service_category_code TEXT NOT NULL DEFAULT 'breakdown',
  priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
  status_code TEXT NOT NULL DEFAULT 'new',
  problem_description TEXT NOT NULL,
  reported_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  primary_engineer_id UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  scheduled_at TIMESTAMPTZ,
  assigned_at TIMESTAMPTZ,
  first_response_at TIMESTAMPTZ,
  resolved_at TIMESTAMPTZ,
  closed_at TIMESTAMPTZ,
  internal_notes TEXT,
  created_by UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  deleted_at TIMESTAMPTZ,
  CONSTRAINT uq_tickets_company_number UNIQUE (company_id, ticket_number)
);

CREATE INDEX idx_service_tickets_company_status ON public.service_tickets(company_id, status_code, priority) WHERE deleted_at IS NULL;
CREATE INDEX idx_service_tickets_customer ON public.service_tickets(company_id, customer_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_service_tickets_machine ON public.service_tickets(machine_id) WHERE machine_id IS NOT NULL;
CREATE INDEX idx_service_tickets_engineer ON public.service_tickets(primary_engineer_id, status_code) WHERE deleted_at IS NULL;
CREATE INDEX idx_service_tickets_contact ON public.service_tickets(contact_id);
CREATE INDEX idx_service_tickets_location ON public.service_tickets(location_id);
CREATE INDEX idx_service_tickets_created_by ON public.service_tickets(created_by);
CREATE INDEX idx_service_tickets_updated_by ON public.service_tickets(updated_by);

CREATE TRIGGER trg_service_tickets_updated_at
  BEFORE UPDATE ON public.service_tickets
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

CREATE TABLE public.ticket_supporters (
  ticket_id UUID NOT NULL REFERENCES public.service_tickets(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  PRIMARY KEY (ticket_id, employee_id)
);

CREATE INDEX idx_ticket_supporters_emp ON public.ticket_supporters(employee_id);

CREATE TABLE public.service_visits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  ticket_id UUID NOT NULL REFERENCES public.service_tickets(id) ON DELETE CASCADE,
  visit_number INT NOT NULL DEFAULT 1,
  lead_engineer_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
  visit_status TEXT NOT NULL DEFAULT 'scheduled' CHECK (
    visit_status IN (
      'scheduled', 'accepted', 'en_route', 'arrived', 'in_progress',
      'waiting_parts', 'escalated', 'completed', 'cancelled'
    )
  ),
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  scheduled_start_at TIMESTAMPTZ NOT NULL,
  scheduled_end_at TIMESTAMPTZ NOT NULL,
  actual_arrival_at TIMESTAMPTZ,
  service_start_at TIMESTAMPTZ,
  service_end_at TIMESTAMPTZ,
  diagnosis TEXT,
  work_performed TEXT,
  technical_findings TEXT,
  engineer_notes TEXT,
  customer_feedback TEXT,
  customer_confirmed BOOLEAN NOT NULL DEFAULT false,
  customer_acknowledged_by TEXT,
  customer_acknowledged_at TIMESTAMPTZ,
  client_sync_id UUID UNIQUE,
  created_by UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT chk_visit_schedule_window CHECK (scheduled_end_at > scheduled_start_at),
  CONSTRAINT uq_visit_ticket_number UNIQUE (ticket_id, visit_number)
);

CREATE INDEX idx_service_visits_ticket ON public.service_visits(ticket_id, visit_number);
CREATE INDEX idx_service_visits_engineer ON public.service_visits(company_id, lead_engineer_id, scheduled_start_at);
CREATE INDEX idx_service_visits_created_by ON public.service_visits(created_by);
CREATE INDEX idx_service_visits_updated_by ON public.service_visits(updated_by);

CREATE TRIGGER trg_service_visits_updated_at
  BEFORE UPDATE ON public.service_visits
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

CREATE TABLE public.visit_engineers (
  visit_id UUID NOT NULL REFERENCES public.service_visits(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  PRIMARY KEY (visit_id, employee_id)
);

CREATE INDEX idx_visit_engineers_emp ON public.visit_engineers(employee_id);

CREATE TABLE public.visit_parts_used (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  visit_id UUID NOT NULL REFERENCES public.service_visits(id) ON DELETE CASCADE,
  product_id UUID REFERENCES public.products(id) ON DELETE SET NULL,
  part_name TEXT NOT NULL,
  part_number TEXT,
  quantity NUMERIC(10, 2) NOT NULL DEFAULT 1 CHECK (quantity > 0),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_visit_parts_visit ON public.visit_parts_used(visit_id);
CREATE INDEX idx_visit_parts_product ON public.visit_parts_used(product_id) WHERE product_id IS NOT NULL;
CREATE INDEX idx_visit_parts_company ON public.visit_parts_used(company_id);

CREATE TABLE public.service_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  ticket_id UUID NOT NULL REFERENCES public.service_tickets(id) ON DELETE CASCADE,
  visit_id UUID NOT NULL REFERENCES public.service_visits(id) ON DELETE CASCADE,
  report_number TEXT NOT NULL,
  resolution_status TEXT NOT NULL,
  recommendations TEXT,
  pdf_storage_path TEXT,
  generated_by UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  generated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_service_reports_number UNIQUE (company_id, report_number)
);

CREATE INDEX idx_service_reports_ticket ON public.service_reports(ticket_id);
CREATE INDEX idx_service_reports_visit ON public.service_reports(visit_id);
CREATE INDEX idx_service_reports_generated_by ON public.service_reports(generated_by);

-- Link calendar_events to service_tickets & service_visits
ALTER TABLE public.calendar_events
  ADD CONSTRAINT fk_calendar_events_ticket
  FOREIGN KEY (service_ticket_id) REFERENCES public.service_tickets(id) ON DELETE SET NULL;

ALTER TABLE public.calendar_events
  ADD CONSTRAINT fk_calendar_events_visit
  FOREIGN KEY (service_visit_id) REFERENCES public.service_visits(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_calendar_events_ticket ON public.calendar_events(service_ticket_id)
  WHERE service_ticket_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_calendar_events_visit ON public.calendar_events(service_visit_id)
  WHERE service_visit_id IS NOT NULL;

-- =============================================================================
-- 3. Row-Level Security
-- =============================================================================

ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.machine_instances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ticket_supporters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_visits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.visit_engineers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.visit_parts_used ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_reports ENABLE ROW LEVEL SECURITY;

-- products
CREATE POLICY "products_select_permitted" ON public.products FOR SELECT TO authenticated
  USING (company_id = private.current_company_id() AND deleted_at IS NULL AND (private.has_permission('catalog', 'view') OR private.has_permission('service', 'view')));
CREATE POLICY "products_insert_permitted" ON public.products FOR INSERT TO authenticated
  WITH CHECK (company_id = private.current_company_id() AND private.has_permission('catalog', 'create'));
CREATE POLICY "products_update_permitted" ON public.products FOR UPDATE TO authenticated
  USING (company_id = private.current_company_id() AND private.has_permission('catalog', 'edit'))
  WITH CHECK (company_id = private.current_company_id() AND private.has_permission('catalog', 'edit'));

-- machine_instances
CREATE POLICY "machines_select_permitted" ON public.machine_instances FOR SELECT TO authenticated
  USING (company_id = private.current_company_id() AND deleted_at IS NULL AND (private.has_permission('catalog', 'view') OR private.has_permission('service', 'view') OR private.has_permission('customers', 'view')));
CREATE POLICY "machines_insert_permitted" ON public.machine_instances FOR INSERT TO authenticated
  WITH CHECK (company_id = private.current_company_id() AND (private.has_permission('catalog', 'create') OR private.has_permission('service', 'create')));
CREATE POLICY "machines_update_permitted" ON public.machine_instances FOR UPDATE TO authenticated
  USING (company_id = private.current_company_id() AND (private.has_permission('catalog', 'edit') OR private.has_permission('service', 'edit')))
  WITH CHECK (company_id = private.current_company_id() AND (private.has_permission('catalog', 'edit') OR private.has_permission('service', 'edit')));

-- service_tickets
CREATE POLICY "tickets_select_permitted" ON public.service_tickets FOR SELECT TO authenticated
  USING (company_id = private.current_company_id() AND deleted_at IS NULL AND private.has_permission('service', 'view'));
CREATE POLICY "tickets_insert_permitted" ON public.service_tickets FOR INSERT TO authenticated
  WITH CHECK (company_id = private.current_company_id() AND private.has_permission('service', 'create'));
CREATE POLICY "tickets_update_permitted" ON public.service_tickets FOR UPDATE TO authenticated
  USING (
    company_id = private.current_company_id()
    AND (
      private.has_permission('service', 'edit')
      OR private.has_permission('service', 'assign')
      OR primary_engineer_id = private.current_employee_id()
    )
  )
  WITH CHECK (
    company_id = private.current_company_id()
    AND (
      private.has_permission('service', 'edit')
      OR private.has_permission('service', 'assign')
      OR primary_engineer_id = private.current_employee_id()
    )
  );

-- ticket_supporters
CREATE POLICY "ticket_supporters_select_company" ON public.ticket_supporters FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.service_tickets t WHERE t.id = ticket_id AND t.company_id = private.current_company_id() AND t.deleted_at IS NULL));
CREATE POLICY "ticket_supporters_insert_permitted" ON public.ticket_supporters FOR INSERT TO authenticated
  WITH CHECK ((private.has_permission('service', 'assign') OR private.has_permission('service', 'create')) AND EXISTS (SELECT 1 FROM public.service_tickets t WHERE t.id = ticket_id AND t.company_id = private.current_company_id()));
CREATE POLICY "ticket_supporters_delete_permitted" ON public.ticket_supporters FOR DELETE TO authenticated
  USING ((private.has_permission('service', 'assign') OR private.has_permission('service', 'edit')) AND EXISTS (SELECT 1 FROM public.service_tickets t WHERE t.id = ticket_id AND t.company_id = private.current_company_id()));

-- service_visits
CREATE POLICY "visits_select_permitted" ON public.service_visits FOR SELECT TO authenticated
  USING (company_id = private.current_company_id() AND private.has_permission('service', 'view'));
CREATE POLICY "visits_insert_permitted" ON public.service_visits FOR INSERT TO authenticated
  WITH CHECK (company_id = private.current_company_id() AND (private.has_permission('service', 'assign') OR private.has_permission('service', 'create')));
CREATE POLICY "visits_update_permitted" ON public.service_visits FOR UPDATE TO authenticated
  USING (
    company_id = private.current_company_id()
    AND (
      private.has_permission('service', 'assign')
      OR private.has_permission('service', 'edit')
      OR lead_engineer_id = private.current_employee_id()
    )
  )
  WITH CHECK (
    company_id = private.current_company_id()
    AND (
      private.has_permission('service', 'assign')
      OR private.has_permission('service', 'edit')
      OR lead_engineer_id = private.current_employee_id()
    )
  );

-- visit_engineers
CREATE POLICY "visit_engineers_select_company" ON public.visit_engineers FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.service_visits v WHERE v.id = visit_id AND v.company_id = private.current_company_id()));
CREATE POLICY "visit_engineers_insert_permitted" ON public.visit_engineers FOR INSERT TO authenticated
  WITH CHECK ((private.has_permission('service', 'assign') OR private.has_permission('service', 'create')) AND EXISTS (SELECT 1 FROM public.service_visits v WHERE v.id = visit_id AND v.company_id = private.current_company_id()));
CREATE POLICY "visit_engineers_delete_permitted" ON public.visit_engineers FOR DELETE TO authenticated
  USING (private.has_permission('service', 'assign') AND EXISTS (SELECT 1 FROM public.service_visits v WHERE v.id = visit_id AND v.company_id = private.current_company_id()));

-- visit_parts_used
CREATE POLICY "visit_parts_select_permitted" ON public.visit_parts_used FOR SELECT TO authenticated
  USING (company_id = private.current_company_id() AND private.has_permission('service', 'view'));
CREATE POLICY "visit_parts_insert_permitted" ON public.visit_parts_used FOR INSERT TO authenticated
  WITH CHECK (company_id = private.current_company_id() AND private.has_permission('service', 'edit'));
CREATE POLICY "visit_parts_delete_permitted" ON public.visit_parts_used FOR DELETE TO authenticated
  USING (company_id = private.current_company_id() AND private.has_permission('service', 'edit'));

-- service_reports
CREATE POLICY "service_reports_select_permitted" ON public.service_reports FOR SELECT TO authenticated
  USING (company_id = private.current_company_id() AND (private.has_permission('service', 'view') OR private.has_permission('customers', 'view')));
CREATE POLICY "service_reports_insert_permitted" ON public.service_reports FOR INSERT TO authenticated
  WITH CHECK (company_id = private.current_company_id() AND private.has_permission('service', 'edit'));
