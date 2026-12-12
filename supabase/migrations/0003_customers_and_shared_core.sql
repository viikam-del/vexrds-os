-- Migration 0003: Central Customer Database and Shared Platform Infrastructure

CREATE TABLE public.customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  customer_code TEXT NOT NULL,
  business_name TEXT NOT NULL,
  normalized_name TEXT GENERATED ALWAYS AS (
    lower(regexp_replace(trim(business_name), '\s+', ' ', 'g'))
  ) STORED,
  category TEXT NOT NULL DEFAULT 'commercial_printer',
  relationship_manager_id UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  billing_address JSONB NOT NULL DEFAULT '{}'::jsonb,
  shipping_address JSONB NOT NULL DEFAULT '{}'::jsonb,
  primary_phone TEXT,
  primary_email TEXT,
  gst_tax_id TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'prospect', 'inactive', 'archived')),
  notes TEXT,
  created_by UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  deleted_at TIMESTAMPTZ,
  CONSTRAINT uq_customers_company_code UNIQUE (company_id, customer_code)
);

CREATE INDEX idx_customers_company_status ON public.customers(company_id, status) WHERE deleted_at IS NULL;
CREATE INDEX idx_customers_rm ON public.customers(relationship_manager_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_customers_name_trgm ON public.customers USING gin (normalized_name gin_trgm_ops) WHERE deleted_at IS NULL;
CREATE INDEX idx_customers_phone_trgm ON public.customers USING gin (primary_phone gin_trgm_ops) WHERE primary_phone IS NOT NULL AND deleted_at IS NULL;

CREATE TRIGGER trg_customers_updated_at
  BEFORE UPDATE ON public.customers
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

CREATE TABLE public.customer_contacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  designation TEXT,
  department TEXT,
  phones TEXT[] NOT NULL DEFAULT '{}',
  emails TEXT[] NOT NULL DEFAULT '{}',
  is_primary BOOLEAN NOT NULL DEFAULT false,
  notes TEXT,
  created_by UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  deleted_at TIMESTAMPTZ
);

CREATE INDEX idx_customer_contacts_customer ON public.customer_contacts(customer_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_customer_contacts_company ON public.customer_contacts(company_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_customer_contacts_phones ON public.customer_contacts USING gin (phones) WHERE deleted_at IS NULL;
CREATE INDEX idx_customer_contacts_emails ON public.customer_contacts USING gin (emails) WHERE deleted_at IS NULL;

CREATE TRIGGER trg_customer_contacts_updated_at
  BEFORE UPDATE ON public.customer_contacts
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

CREATE TABLE public.customer_locations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  location_name TEXT NOT NULL,
  address_line1 TEXT NOT NULL,
  address_line2 TEXT,
  city TEXT NOT NULL,
  state TEXT,
  postal_code TEXT,
  country TEXT NOT NULL DEFAULT 'India',
  site_contact_id UUID REFERENCES public.customer_contacts(id) ON DELETE SET NULL,
  is_primary BOOLEAN NOT NULL DEFAULT false,
  notes TEXT,
  created_by UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  deleted_at TIMESTAMPTZ
);

CREATE INDEX idx_customer_locations_customer ON public.customer_locations(customer_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_customer_locations_company ON public.customer_locations(company_id) WHERE deleted_at IS NULL;

CREATE TRIGGER trg_customer_locations_updated_at
  BEFORE UPDATE ON public.customer_locations
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

CREATE TABLE public.attachments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  entity_type TEXT NOT NULL CHECK (entity_type IN (
    'customer', 'lead', 'opportunity', 'service_ticket', 'service_visit',
    'machine', 'product', 'kb_document', 'task', 'calendar_event'
  )),
  entity_id UUID NOT NULL,
  bucket_name TEXT NOT NULL DEFAULT 'company-attachments',
  storage_path TEXT NOT NULL,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes BIGINT NOT NULL CHECK (size_bytes >= 0),
  uploaded_by UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  deleted_at TIMESTAMPTZ
);

CREATE INDEX idx_attachments_entity ON public.attachments(company_id, entity_type, entity_id) WHERE deleted_at IS NULL;

CREATE TABLE public.record_comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  entity_type TEXT NOT NULL CHECK (entity_type IN (
    'customer', 'lead', 'opportunity', 'service_ticket', 'service_visit', 'machine', 'task'
  )),
  entity_id UUID NOT NULL,
  author_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  is_internal BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  deleted_at TIMESTAMPTZ
);

CREATE INDEX idx_record_comments_entity ON public.record_comments(company_id, entity_type, entity_id, created_at DESC) WHERE deleted_at IS NULL;

CREATE TRIGGER trg_record_comments_updated_at
  BEFORE UPDATE ON public.record_comments
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

CREATE TABLE public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  recipient_employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  entity_type TEXT,
  entity_id UUID,
  action_url TEXT,
  is_read BOOLEAN NOT NULL DEFAULT false,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_notifications_inbox ON public.notifications(recipient_employee_id, is_read, created_at DESC);
CREATE INDEX idx_notifications_company ON public.notifications(company_id, created_at DESC);

CREATE TABLE public.activity_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  actor_employee_id UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  summary TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id UUID NOT NULL,
  customer_id UUID REFERENCES public.customers(id) ON DELETE SET NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_activity_logs_entity ON public.activity_logs(company_id, entity_type, entity_id, occurred_at DESC);
CREATE INDEX idx_activity_logs_customer ON public.activity_logs(company_id, customer_id, occurred_at DESC) WHERE customer_id IS NOT NULL;

CREATE TABLE public.approval_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  request_type TEXT NOT NULL CHECK (request_type IN (
    'conflict_override', 'assignment_approval', 'record_change', 'admin_action'
  )),
  entity_type TEXT NOT NULL,
  entity_id UUID NOT NULL,
  requested_by UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  approver_id UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled')),
  decision_note TEXT,
  decided_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_approval_requests_pending ON public.approval_requests(company_id, status, created_at DESC);

-- Append-only immutable audit log
CREATE TABLE public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  actor_user_id UUID,
  actor_employee_id UUID,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id UUID,
  previous_values JSONB,
  new_values JSONB,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_audit_logs_company_created ON public.audit_logs(company_id, created_at DESC);
CREATE INDEX idx_audit_logs_entity ON public.audit_logs(company_id, entity_type, entity_id);
