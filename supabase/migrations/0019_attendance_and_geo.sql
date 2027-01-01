-- Migration 0019: Attendance, Leave & Field Checkpoint Tracking + Customer Geo Columns

-- =============================================================================
-- 1. Permissions Catalog & Role Seeding (existing companies + bootstrap helper)
-- =============================================================================

INSERT INTO public.permissions (module, action, description) VALUES
  ('attendance', 'view_own', 'View own attendance history, route summary, leave balances, and holidays'),
  ('attendance', 'punch', 'Check in, check out, and log field checkpoints'),
  ('attendance', 'view_team', 'View attendance status and field route summaries for direct reports without home PII or selfies'),
  ('attendance', 'view_all', 'View company-wide attendance muster roll and field route summaries without home PII or selfies'),
  ('attendance', 'view_pii', 'View employee home addresses, home coordinates, and signed attendance selfie URLs'),
  ('attendance', 'manage', 'Configure attendance policies, home coordinates, holidays, leave balances, rollout date, and manual overrides'),
  ('attendance', 'approve', 'Approve or reject leave requests and attendance regularization requests'),
  ('attendance', 'export', 'Export monthly attendance register CSV for payroll/CA')
ON CONFLICT (module, action) DO NOTHING;

-- Assign attendance permissions idempotently to existing companies' system roles
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.module = 'attendance'
WHERE r.code = 'management_admin'
ON CONFLICT DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p
  ON p.module = 'attendance'
 AND p.action IN ('view_own', 'punch', 'view_team', 'approve')
WHERE r.code = 'head_engineer'
ON CONFLICT DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p
  ON p.module = 'attendance'
 AND p.action IN ('view_own', 'punch')
WHERE r.code IN ('field_engineer', 'sales_rep', 'operations_coordinator')
ON CONFLICT DO NOTHING;

-- Update bootstrap_company_defaults so newly created companies receive attendance permissions
CREATE OR REPLACE FUNCTION private.bootstrap_company_defaults(p_company_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role_admin UUID;
  v_role_head_eng UUID;
  v_role_eng UUID;
  v_role_sales UUID;
  v_role_ops UUID;
BEGIN
  -- 1. Seed default roles
  INSERT INTO public.roles (company_id, code, name, description, is_system)
  VALUES
    (p_company_id, 'management_admin', 'Management / Admin', 'Full executive visibility and system administration', true),
    (p_company_id, 'head_engineer', 'Head Engineer', 'Supervises engineering, dispatches service calls, approves technical work', true),
    (p_company_id, 'field_engineer', 'Field Engineer', 'Executes service visits, installations, repairs, and technical demos', true),
    (p_company_id, 'sales_rep', 'Sales & Marketing', 'Manages leads, pipeline, customer acquisition, and follow-ups', true),
    (p_company_id, 'operations_coordinator', 'Operations Coordinator', 'Coordinates customers, orders, catalog, tasks, and cross-team workflows', true)
  ON CONFLICT (company_id, code) DO NOTHING;

  SELECT id INTO v_role_admin FROM public.roles WHERE company_id = p_company_id AND code = 'management_admin';
  SELECT id INTO v_role_head_eng FROM public.roles WHERE company_id = p_company_id AND code = 'head_engineer';
  SELECT id INTO v_role_eng FROM public.roles WHERE company_id = p_company_id AND code = 'field_engineer';
  SELECT id INTO v_role_sales FROM public.roles WHERE company_id = p_company_id AND code = 'sales_rep';
  SELECT id INTO v_role_ops FROM public.roles WHERE company_id = p_company_id AND code = 'operations_coordinator';

  -- Admin gets all permissions (including all 8 attendance.* permissions)
  INSERT INTO public.role_permissions (role_id, permission_id)
  SELECT v_role_admin, p.id FROM public.permissions p
  ON CONFLICT DO NOTHING;

  -- Head Engineer (view_own, punch, view_team, approve — NO view_pii, view_all, manage, export)
  INSERT INTO public.role_permissions (role_id, permission_id)
  SELECT v_role_head_eng, p.id FROM public.permissions p
  WHERE (p.module = 'customers' AND p.action IN ('view', 'create', 'edit'))
     OR (p.module = 'crm' AND p.action IN ('view'))
     OR (p.module = 'service' AND p.action IN ('view', 'create', 'edit', 'assign', 'approve', 'export'))
     OR (p.module = 'calendar' AND p.action IN ('view', 'create', 'edit', 'assign', 'override_conflict'))
     OR (p.module = 'tasks' AND p.action IN ('view', 'create', 'edit', 'assign'))
     OR (p.module = 'catalog' AND p.action IN ('view', 'create', 'edit', 'approve', 'export'))
     OR (p.module = 'analytics' AND p.action IN ('view', 'export'))
     OR (p.module = 'attendance' AND p.action IN ('view_own', 'punch', 'view_team', 'approve'))
     OR (p.module = 'admin' AND p.action IN ('view', 'approve'))
  ON CONFLICT DO NOTHING;

  -- Field Engineer
  INSERT INTO public.role_permissions (role_id, permission_id)
  SELECT v_role_eng, p.id FROM public.permissions p
  WHERE (p.module = 'customers' AND p.action IN ('view'))
     OR (p.module = 'crm' AND p.action IN ('view'))
     OR (p.module = 'service' AND p.action IN ('view', 'create', 'edit'))
     OR (p.module = 'calendar' AND p.action IN ('view', 'create', 'edit'))
     OR (p.module = 'tasks' AND p.action IN ('view', 'create', 'edit'))
     OR (p.module = 'catalog' AND p.action IN ('view', 'create'))
     OR (p.module = 'analytics' AND p.action IN ('view'))
     OR (p.module = 'attendance' AND p.action IN ('view_own', 'punch'))
  ON CONFLICT DO NOTHING;

  -- Sales & Marketing
  INSERT INTO public.role_permissions (role_id, permission_id)
  SELECT v_role_sales, p.id FROM public.permissions p
  WHERE (p.module = 'customers' AND p.action IN ('view', 'create', 'edit', 'export'))
     OR (p.module = 'crm' AND p.action IN ('view', 'create', 'edit', 'assign', 'export'))
     OR (p.module = 'service' AND p.action IN ('view', 'create'))
     OR (p.module = 'calendar' AND p.action IN ('view', 'create', 'edit', 'assign'))
     OR (p.module = 'tasks' AND p.action IN ('view', 'create', 'edit', 'assign'))
     OR (p.module = 'catalog' AND p.action IN ('view'))
     OR (p.module = 'analytics' AND p.action IN ('view'))
     OR (p.module = 'attendance' AND p.action IN ('view_own', 'punch'))
  ON CONFLICT DO NOTHING;

  -- Operations Coordinator
  INSERT INTO public.role_permissions (role_id, permission_id)
  SELECT v_role_ops, p.id FROM public.permissions p
  WHERE (p.module = 'customers' AND p.action IN ('view', 'create', 'edit', 'assign', 'export'))
     OR (p.module = 'crm' AND p.action IN ('view', 'create'))
     OR (p.module = 'service' AND p.action IN ('view', 'create', 'edit'))
     OR (p.module = 'calendar' AND p.action IN ('view', 'create', 'edit', 'assign'))
     OR (p.module = 'tasks' AND p.action IN ('view', 'create', 'edit', 'assign'))
     OR (p.module = 'catalog' AND p.action IN ('view', 'create', 'edit'))
     OR (p.module = 'analytics' AND p.action IN ('view'))
     OR (p.module = 'attendance' AND p.action IN ('view_own', 'punch'))
  ON CONFLICT DO NOTHING;

  -- 2. Seed default capabilities
  INSERT INTO public.capabilities (company_id, code, name, category, description) VALUES
    (p_company_id, 'dtf_specialist', 'DTF Printer Specialist', 'engineering', 'Installation, calibration, and repair of DTF systems'),
    (p_company_id, 'sublimation_specialist', 'Sublimation Specialist', 'engineering', 'Installation and support for sublimation printers'),
    (p_company_id, 'uv_specialist', 'UV & UV Hybrid Specialist', 'engineering', 'Commissioning and diagnostics for UV and UV Hybrid machinery'),
    (p_company_id, 'installation_commissioning', 'Installation & Commissioning', 'engineering', 'On-site installation, setup, and customer handover'),
    (p_company_id, 'technical_demo', 'Product Demonstration', 'cross_functional', 'Conducts live machine demonstrations for prospective customers'),
    (p_company_id, 'sales_acquisition', 'Sales & Lead Management', 'sales', 'Lead qualification, negotiation, and closing'),
    (p_company_id, 'customer_coordination', 'Customer Coordination', 'operations', 'Account coordination, consumables, and scheduling'),
    (p_company_id, 'dispatch_lead', 'Engineering Dispatch Lead', 'management', 'Allocates service calls and approves technical escalations')
  ON CONFLICT (company_id, code) DO NOTHING;

  -- 3. Seed configurable system lists
  INSERT INTO public.system_configs (company_id, config_type, code, label, color, sort_order, is_default) VALUES
    -- Customer categories
    (p_company_id, 'customer_category', 'apparel_garment', 'Apparel & Garment Printing', 'blue', 1, true),
    (p_company_id, 'customer_category', 'signage_display', 'Signage & Display', 'indigo', 2, false),
    (p_company_id, 'customer_category', 'packaging_labels', 'Packaging & Labels', 'emerald', 3, false),
    (p_company_id, 'customer_category', 'commercial_print', 'Commercial Print House', 'slate', 4, false),
    (p_company_id, 'customer_category', 'promotional_gifts', 'Promotional & Custom Gifts', 'amber', 5, false),
    -- Lead sources
    (p_company_id, 'lead_source', 'manual', 'Manual Entry', 'slate', 1, true),
    (p_company_id, 'lead_source', 'customer_visit', 'Customer Visit', 'blue', 2, false),
    (p_company_id, 'lead_source', 'phone_enquiry', 'Phone Enquiry', 'emerald', 3, false),
    (p_company_id, 'lead_source', 'referral', 'Referral', 'indigo', 4, false),
    (p_company_id, 'lead_source', 'website', 'Website Enquiry', 'sky', 5, false),
    -- Pipeline stages
    (p_company_id, 'pipeline_stage', 'new_lead', 'New Lead', 'slate', 1, true),
    (p_company_id, 'pipeline_stage', 'contacted', 'Contacted', 'sky', 2, false),
    (p_company_id, 'pipeline_stage', 'interested', 'Interested', 'blue', 3, false),
    (p_company_id, 'pipeline_stage', 'meeting_scheduled', 'Meeting Scheduled', 'indigo', 4, false),
    (p_company_id, 'pipeline_stage', 'product_demo', 'Product Demonstration', 'amber', 5, false),
    (p_company_id, 'pipeline_stage', 'negotiation', 'Negotiation', 'orange', 6, false),
    (p_company_id, 'pipeline_stage', 'won', 'Won', 'emerald', 7, false),
    (p_company_id, 'pipeline_stage', 'lost', 'Lost', 'rose', 8, false),
    -- Service categories
    (p_company_id, 'service_category', 'installation', 'Installation', 'emerald', 1, false),
    (p_company_id, 'service_category', 'commissioning', 'Commissioning', 'teal', 2, false),
    (p_company_id, 'service_category', 'breakdown', 'Breakdown', 'rose', 3, true),
    (p_company_id, 'service_category', 'repair', 'Repair', 'orange', 4, false),
    (p_company_id, 'service_category', 'maintenance', 'Maintenance', 'blue', 5, false),
    (p_company_id, 'service_category', 'inspection', 'Inspection', 'sky', 6, false),
    (p_company_id, 'service_category', 'technical_consultation', 'Technical Consultation', 'indigo', 7, false),
    (p_company_id, 'service_category', 'customer_training', 'Customer Training', 'amber', 8, false),
    (p_company_id, 'service_category', 'other', 'Other', 'slate', 9, false),
    -- Service ticket statuses
    (p_company_id, 'ticket_status', 'new', 'New', 'slate', 1, true),
    (p_company_id, 'ticket_status', 'pending_assignment', 'Pending Assignment', 'amber', 2, false),
    (p_company_id, 'ticket_status', 'assigned', 'Assigned', 'sky', 3, false),
    (p_company_id, 'ticket_status', 'scheduled', 'Scheduled', 'blue', 4, false),
    (p_company_id, 'ticket_status', 'in_progress', 'In Progress', 'indigo', 5, false),
    (p_company_id, 'ticket_status', 'waiting_customer', 'Waiting for Customer', 'orange', 6, false),
    (p_company_id, 'ticket_status', 'waiting_parts', 'Waiting for Parts', 'amber', 7, false),
    (p_company_id, 'ticket_status', 'escalated', 'Escalated', 'rose', 8, false),
    (p_company_id, 'ticket_status', 'resolved', 'Resolved', 'emerald', 9, false),
    (p_company_id, 'ticket_status', 'closed', 'Closed', 'slate', 10, false),
    -- Task priorities
    (p_company_id, 'priority', 'low', 'Low', 'slate', 1, false),
    (p_company_id, 'priority', 'medium', 'Medium', 'blue', 2, true),
    (p_company_id, 'priority', 'high', 'High', 'amber', 3, false),
    (p_company_id, 'priority', 'urgent', 'Urgent', 'rose', 4, false),
    -- Event categories
    (p_company_id, 'event_category', 'sales_meeting', 'Sales Meeting', 'blue', 1, true),
    (p_company_id, 'event_category', 'customer_visit', 'Customer Visit', 'indigo', 2, false),
    (p_company_id, 'event_category', 'product_demo', 'Product Demonstration', 'amber', 3, false),
    (p_company_id, 'event_category', 'service_call', 'Engineering Service Call', 'rose', 4, false),
    (p_company_id, 'event_category', 'installation', 'Machine Installation', 'emerald', 5, false),
    (p_company_id, 'event_category', 'maintenance_visit', 'Maintenance Visit', 'teal', 6, false),
    (p_company_id, 'event_category', 'technical_consultation', 'Technical Consultation', 'sky', 7, false),
    (p_company_id, 'event_category', 'internal_meeting', 'Internal Meeting', 'slate', 8, false),
    (p_company_id, 'event_category', 'employee_task', 'Employee Task', 'slate', 9, false),
    (p_company_id, 'event_category', 'training', 'Training', 'indigo', 10, false),
    (p_company_id, 'event_category', 'other', 'Other', 'slate', 11, false),
    -- Product categories
    (p_company_id, 'product_category', 'dtf_printers', 'DTF Printers', 'blue', 1, true),
    (p_company_id, 'product_category', 'sublimation_printers', 'Sublimation Printers', 'sky', 2, false),
    (p_company_id, 'product_category', 'uv_printers', 'UV Printers', 'indigo', 3, false),
    (p_company_id, 'product_category', 'uv_hybrid_printers', 'UV Hybrid Printers', 'emerald', 4, false),
    (p_company_id, 'product_category', 'consumables', 'Printing Consumables', 'amber', 5, false),
    (p_company_id, 'product_category', 'spare_parts', 'Spare Parts', 'orange', 6, false),
    (p_company_id, 'product_category', 'accessories', 'Accessories', 'slate', 7, false)
  ON CONFLICT (company_id, config_type, code) DO NOTHING;
END;
$$;

-- =============================================================================
-- 2. Extend public.customer_locations with Geo Columns + Narrow Pin RPC
-- =============================================================================

ALTER TABLE public.customer_locations
  ADD COLUMN IF NOT EXISTS lat DOUBLE PRECISION CHECK (lat IS NULL OR lat BETWEEN -90 AND 90),
  ADD COLUMN IF NOT EXISTS lng DOUBLE PRECISION CHECK (lng IS NULL OR lng BETWEEN -180 AND 180),
  ADD COLUMN IF NOT EXISTS geofence_radius_m INTEGER NOT NULL DEFAULT 150 CHECK (geofence_radius_m BETWEEN 20 AND 5000),
  ADD COLUMN IF NOT EXISTS geo_source TEXT CHECK (geo_source IS NULL OR geo_source IN ('manual', 'gps_capture', 'map_link', 'geocoded')),
  ADD COLUMN IF NOT EXISTS geo_updated_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_customer_locations_geo
  ON public.customer_locations(company_id)
  WHERE deleted_at IS NULL AND lat IS NOT NULL AND lng IS NOT NULL;

CREATE OR REPLACE FUNCTION public.pin_customer_location_coords(
  p_location_id UUID,
  p_lat DOUBLE PRECISION,
  p_lng DOUBLE PRECISION,
  p_geo_source TEXT
)
RETURNS public.customer_locations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_company_id UUID;
  v_emp_id UUID;
  v_loc public.customer_locations%ROWTYPE;
BEGIN
  v_company_id := private.current_company_id();
  v_emp_id := private.current_employee_id();

  IF v_company_id IS NULL OR v_emp_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT (private.has_permission('customers', 'view') AND private.has_permission('attendance', 'punch')) THEN
    RAISE EXCEPTION 'Permission denied to pin customer location coordinates';
  END IF;

  IF p_location_id IS NULL THEN
    RAISE EXCEPTION 'Location id is required';
  END IF;

  IF p_lat IS NULL OR NOT (p_lat >= -90 AND p_lat <= 90) THEN
    RAISE EXCEPTION 'Latitude must be between -90 and 90';
  END IF;

  IF p_lng IS NULL OR NOT (p_lng >= -180 AND p_lng <= 180) THEN
    RAISE EXCEPTION 'Longitude must be between -180 and 180';
  END IF;

  IF p_geo_source IS NULL OR p_geo_source NOT IN ('manual', 'gps_capture', 'map_link', 'geocoded') THEN
    RAISE EXCEPTION 'Invalid geo_source';
  END IF;

  SELECT * INTO v_loc
  FROM public.customer_locations cl
  WHERE cl.id = p_location_id
    AND cl.company_id = v_company_id
    AND cl.deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Customer location not found';
  END IF;

  IF v_loc.lat IS NOT NULL OR v_loc.lng IS NOT NULL THEN
    RAISE EXCEPTION 'Customer location is already pinned; updating existing coordinates requires customers.edit';
  END IF;

  UPDATE public.customer_locations
  SET
    lat = p_lat,
    lng = p_lng,
    geo_source = p_geo_source,
    geo_updated_at = timezone('utc', now())
  WHERE id = v_loc.id
    AND company_id = v_company_id
    AND lat IS NULL
    AND lng IS NULL
  RETURNING * INTO v_loc;

  INSERT INTO public.audit_logs (
    company_id, actor_user_id, actor_employee_id, action, entity_type, entity_id,
    previous_values, new_values, metadata
  ) VALUES (
    v_company_id,
    (SELECT auth.uid()),
    v_emp_id,
    'pin_coords',
    'customer_location',
    v_loc.id,
    jsonb_build_object('lat', NULL, 'lng', NULL, 'geo_source', NULL),
    jsonb_build_object('lat', v_loc.lat, 'lng', v_loc.lng, 'geo_source', v_loc.geo_source),
    jsonb_build_object('customer_id', v_loc.customer_id)
  );

  RETURN v_loc;
END;
$$;

REVOKE ALL ON FUNCTION public.pin_customer_location_coords(UUID, DOUBLE PRECISION, DOUBLE PRECISION, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pin_customer_location_coords(UUID, DOUBLE PRECISION, DOUBLE PRECISION, TEXT) TO authenticated;

-- =============================================================================
-- 3. New Attendance Tables (7 tables)
-- =============================================================================

-- 3.1 attendance_policies
CREATE TABLE public.attendance_policies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  rollout_date DATE NOT NULL DEFAULT CURRENT_DATE,
  office_name TEXT,
  office_address TEXT,
  office_lat DOUBLE PRECISION CHECK (office_lat IS NULL OR office_lat BETWEEN -90 AND 90),
  office_lng DOUBLE PRECISION CHECK (office_lng IS NULL OR office_lng BETWEEN -180 AND 180),
  office_radius_m INTEGER NOT NULL DEFAULT 200 CHECK (office_radius_m BETWEEN 20 AND 5000),
  default_home_exclusion_radius_m INTEGER NOT NULL DEFAULT 300 CHECK (default_home_exclusion_radius_m BETWEEN 50 AND 10000),
  default_attendance_mode TEXT NOT NULL DEFAULT 'home_exclusion_only'
    CHECK (default_attendance_mode IN ('home_exclusion_only', 'office_and_home', 'office_only', 'unrestricted')),
  shift_grace_minutes INTEGER NOT NULL DEFAULT 15 CHECK (shift_grace_minutes BETWEEN 0 AND 180),
  half_day_threshold_minutes INTEGER NOT NULL DEFAULT 240 CHECK (half_day_threshold_minutes BETWEEN 60 AND 720),
  full_day_threshold_minutes INTEGER NOT NULL DEFAULT 420 CHECK (full_day_threshold_minutes BETWEEN 120 AND 960),
  unknown_stop_threshold_minutes INTEGER NOT NULL DEFAULT 15 CHECK (unknown_stop_threshold_minutes BETWEEN 5 AND 240),
  max_gps_accuracy_m INTEGER NOT NULL DEFAULT 250 CHECK (max_gps_accuracy_m BETWEEN 20 AND 2000),
  require_selfie_on_punch BOOLEAN NOT NULL DEFAULT true,
  default_annual_leave_quota JSONB NOT NULL DEFAULT '{"casual": 12, "sick": 6, "earned": 12}'::jsonb,
  updated_by UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_attendance_policies_company UNIQUE (company_id),
  CONSTRAINT chk_attendance_policy_thresholds CHECK (full_day_threshold_minutes >= half_day_threshold_minutes)
);

CREATE INDEX IF NOT EXISTS idx_attendance_policies_updated_by
  ON public.attendance_policies(updated_by);

CREATE TRIGGER trg_attendance_policies_updated_at
  BEFORE UPDATE ON public.attendance_policies
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

-- 3.2 employee_attendance_profiles (strictly isolated PII)
CREATE TABLE public.employee_attendance_profiles (
  employee_id UUID PRIMARY KEY REFERENCES public.employees(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  joining_date DATE,
  home_address TEXT,
  home_lat DOUBLE PRECISION CHECK (home_lat IS NULL OR home_lat BETWEEN -90 AND 90),
  home_lng DOUBLE PRECISION CHECK (home_lng IS NULL OR home_lng BETWEEN -180 AND 180),
  home_exclusion_radius_m INTEGER CHECK (home_exclusion_radius_m IS NULL OR home_exclusion_radius_m BETWEEN 50 AND 10000),
  attendance_mode TEXT CHECK (attendance_mode IS NULL OR attendance_mode IN ('home_exclusion_only', 'office_and_home', 'office_only', 'unrestricted')),
  reference_selfie_path TEXT,
  updated_by UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_emp_attendance_profiles_company
  ON public.employee_attendance_profiles(company_id);
CREATE INDEX IF NOT EXISTS idx_emp_attendance_profiles_updated_by
  ON public.employee_attendance_profiles(updated_by);

CREATE TRIGGER trg_emp_attendance_profiles_updated_at
  BEFORE UPDATE ON public.employee_attendance_profiles
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

-- 3.3 attendance_days
CREATE TABLE public.attendance_days (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  attendance_date DATE NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('present', 'half_day', 'absent', 'paid_leave', 'unpaid_leave', 'holiday', 'week_off')),
  computed_status TEXT CHECK (computed_status IS NULL OR computed_status IN ('present', 'half_day', 'absent', 'paid_leave', 'unpaid_leave', 'holiday', 'week_off')),
  is_late BOOLEAN NOT NULL DEFAULT false,
  is_field_duty BOOLEAN NOT NULL DEFAULT false,
  leave_portion TEXT NOT NULL DEFAULT 'none' CHECK (leave_portion IN ('none', 'full', 'first_half', 'second_half')),
  leave_pay_type TEXT CHECK (leave_pay_type IS NULL OR leave_pay_type IN ('paid', 'unpaid')),
  check_in_at TIMESTAMPTZ,
  check_out_at TIMESTAMPTZ,
  worked_minutes INTEGER NOT NULL DEFAULT 0 CHECK (worked_minutes >= 0),
  late_minutes INTEGER NOT NULL DEFAULT 0 CHECK (late_minutes >= 0),
  is_flagged BOOLEAN NOT NULL DEFAULT false,
  flags TEXT[] NOT NULL DEFAULT '{}',
  is_manual_override BOOLEAN NOT NULL DEFAULT false,
  override_reason TEXT,
  overridden_by UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  overridden_at TIMESTAMPTZ,
  source_leave_request_id UUID,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_attendance_days_emp_date UNIQUE (company_id, employee_id, attendance_date),
  CONSTRAINT chk_attendance_days_punch_order CHECK (check_out_at IS NULL OR check_in_at IS NULL OR check_out_at >= check_in_at)
);

CREATE INDEX IF NOT EXISTS idx_attendance_days_company_date
  ON public.attendance_days(company_id, attendance_date DESC);
CREATE INDEX IF NOT EXISTS idx_attendance_days_emp_date
  ON public.attendance_days(employee_id, attendance_date DESC);
CREATE INDEX IF NOT EXISTS idx_attendance_days_overridden_by
  ON public.attendance_days(overridden_by)
  WHERE overridden_by IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_attendance_days_source_leave
  ON public.attendance_days(source_leave_request_id)
  WHERE source_leave_request_id IS NOT NULL;

CREATE TRIGGER trg_attendance_days_updated_at
  BEFORE UPDATE ON public.attendance_days
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

-- 3.4 location_checkpoints (append-only)
CREATE TABLE public.location_checkpoints (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  attendance_day_id UUID REFERENCES public.attendance_days(id) ON DELETE SET NULL,
  attendance_date DATE NOT NULL,
  checkpoint_type TEXT NOT NULL CHECK (checkpoint_type IN ('check_in', 'travel_start', 'stop_arrive', 'stop_leave', 'check_out', 'manual_ping')),
  source TEXT NOT NULL DEFAULT 'pwa_manual' CHECK (source IN ('pwa_manual', 'visit_sync', 'native_bg')),
  captured_at TIMESTAMPTZ NOT NULL,
  server_received_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  lat DOUBLE PRECISION NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng DOUBLE PRECISION NOT NULL CHECK (lng BETWEEN -180 AND 180),
  accuracy_m NUMERIC(8,2) CHECK (accuracy_m IS NULL OR accuracy_m >= 0),
  distance_from_home_m NUMERIC(10,2) CHECK (distance_from_home_m IS NULL OR distance_from_home_m >= 0),
  distance_from_office_m NUMERIC(10,2) CHECK (distance_from_office_m IS NULL OR distance_from_office_m >= 0),
  matched_customer_id UUID REFERENCES public.customers(id) ON DELETE SET NULL,
  matched_customer_location_id UUID REFERENCES public.customer_locations(id) ON DELETE SET NULL,
  matched_distance_m NUMERIC(10,2) CHECK (matched_distance_m IS NULL OR matched_distance_m >= 0),
  service_visit_id UUID REFERENCES public.service_visits(id) ON DELETE SET NULL,
  calendar_event_id UUID REFERENCES public.calendar_events(id) ON DELETE SET NULL,
  label TEXT,
  selfie_storage_path TEXT,
  verification_status TEXT NOT NULL DEFAULT 'not_checked'
    CHECK (verification_status IN ('not_checked', 'pending', 'verified', 'mismatch', 'failed')),
  verification_score NUMERIC(5,4) CHECK (verification_score IS NULL OR verification_score BETWEEN 0 AND 1),
  geofence_result TEXT NOT NULL DEFAULT 'allowed'
    CHECK (geofence_result IN ('allowed', 'flagged', 'blocked_override')),
  flags TEXT[] NOT NULL DEFAULT '{}',
  client_sync_id TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_location_checkpoints_client_sync
  ON public.location_checkpoints(company_id, client_sync_id)
  WHERE client_sync_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_location_checkpoints_emp_date
  ON public.location_checkpoints(company_id, employee_id, attendance_date, captured_at);
CREATE INDEX IF NOT EXISTS idx_location_checkpoints_day
  ON public.location_checkpoints(attendance_day_id)
  WHERE attendance_day_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_location_checkpoints_customer
  ON public.location_checkpoints(matched_customer_id)
  WHERE matched_customer_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_location_checkpoints_customer_loc
  ON public.location_checkpoints(matched_customer_location_id)
  WHERE matched_customer_location_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_location_checkpoints_visit
  ON public.location_checkpoints(service_visit_id)
  WHERE service_visit_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_location_checkpoints_event
  ON public.location_checkpoints(calendar_event_id)
  WHERE calendar_event_id IS NOT NULL;

-- 3.5 company_holidays
CREATE TABLE public.company_holidays (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  holiday_date DATE NOT NULL,
  name TEXT NOT NULL,
  holiday_type TEXT NOT NULL DEFAULT 'public' CHECK (holiday_type IN ('public', 'optional', 'company')),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_by UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_company_holidays_company_date UNIQUE (company_id, holiday_date)
);

CREATE INDEX IF NOT EXISTS idx_company_holidays_lookup
  ON public.company_holidays(company_id, holiday_date)
  WHERE is_active = true;
CREATE INDEX IF NOT EXISTS idx_company_holidays_created_by
  ON public.company_holidays(created_by);

CREATE TRIGGER trg_company_holidays_updated_at
  BEFORE UPDATE ON public.company_holidays
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

-- 3.6 leave_requests
CREATE TABLE public.leave_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  leave_type TEXT NOT NULL CHECK (leave_type IN ('casual', 'sick', 'earned', 'unpaid', 'comp_off')),
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  is_half_day BOOLEAN NOT NULL DEFAULT false,
  half_day_period TEXT CHECK (half_day_period IS NULL OR half_day_period IN ('first_half', 'second_half')),
  days_count NUMERIC(4,1) NOT NULL CHECK (days_count > 0),
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled')),
  approval_request_id UUID REFERENCES public.approval_requests(id) ON DELETE SET NULL,
  unavailability_id UUID REFERENCES public.employee_unavailability(id) ON DELETE SET NULL,
  decided_by UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  decision_note TEXT,
  decided_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT chk_leave_requests_dates CHECK (end_date >= start_date),
  CONSTRAINT chk_leave_requests_half_day CHECK (
    (is_half_day = false AND half_day_period IS NULL)
    OR (is_half_day = true AND start_date = end_date AND half_day_period IS NOT NULL AND days_count = 0.5)
  )
);

CREATE INDEX IF NOT EXISTS idx_leave_requests_company_status
  ON public.leave_requests(company_id, status, start_date DESC);
CREATE INDEX IF NOT EXISTS idx_leave_requests_emp
  ON public.leave_requests(employee_id, start_date DESC);
CREATE INDEX IF NOT EXISTS idx_leave_requests_approval
  ON public.leave_requests(approval_request_id)
  WHERE approval_request_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_leave_requests_unavailability
  ON public.leave_requests(unavailability_id)
  WHERE unavailability_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_leave_requests_decided_by
  ON public.leave_requests(decided_by)
  WHERE decided_by IS NOT NULL;

CREATE TRIGGER trg_leave_requests_updated_at
  BEFORE UPDATE ON public.leave_requests
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

-- Add deferred FK from attendance_days to leave_requests
ALTER TABLE public.attendance_days
  DROP CONSTRAINT IF EXISTS fk_attendance_days_source_leave_request;

ALTER TABLE public.attendance_days
  ADD CONSTRAINT fk_attendance_days_source_leave_request
  FOREIGN KEY (source_leave_request_id)
  REFERENCES public.leave_requests(id)
  ON DELETE SET NULL;

-- 3.7 leave_balances (allows negative remaining balance)
CREATE TABLE public.leave_balances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  year SMALLINT NOT NULL CHECK (year BETWEEN 2000 AND 2100),
  leave_type TEXT NOT NULL CHECK (leave_type IN ('casual', 'sick', 'earned', 'unpaid', 'comp_off')),
  allocated_days NUMERIC(5,1) NOT NULL DEFAULT 0,
  carried_forward_days NUMERIC(5,1) NOT NULL DEFAULT 0,
  used_days NUMERIC(5,1) NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_leave_balances_emp_year_type UNIQUE (company_id, employee_id, year, leave_type)
);

CREATE INDEX IF NOT EXISTS idx_leave_balances_emp_year
  ON public.leave_balances(employee_id, year);

CREATE TRIGGER trg_leave_balances_updated_at
  BEFORE UPDATE ON public.leave_balances
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

-- =============================================================================
-- 4. Enable RLS & Policies on New Tables (split INSERT/UPDATE/DELETE per 0017)
-- =============================================================================

ALTER TABLE public.attendance_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_attendance_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_days ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.location_checkpoints ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_holidays ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leave_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leave_balances ENABLE ROW LEVEL SECURITY;

-- attendance_policies
CREATE POLICY "attendance_policies_select_company" ON public.attendance_policies
  FOR SELECT TO authenticated
  USING (company_id = private.current_company_id());

CREATE POLICY "attendance_policies_insert_manage" ON public.attendance_policies
  FOR INSERT TO authenticated
  WITH CHECK (
    company_id = private.current_company_id()
    AND private.has_permission('attendance', 'manage')
  );

CREATE POLICY "attendance_policies_update_manage" ON public.attendance_policies
  FOR UPDATE TO authenticated
  USING (
    company_id = private.current_company_id()
    AND private.has_permission('attendance', 'manage')
  )
  WITH CHECK (
    company_id = private.current_company_id()
    AND private.has_permission('attendance', 'manage')
  );

CREATE POLICY "attendance_policies_delete_manage" ON public.attendance_policies
  FOR DELETE TO authenticated
  USING (
    company_id = private.current_company_id()
    AND private.has_permission('attendance', 'manage')
  );

-- employee_attendance_profiles (STRICT PII isolation: self OR view_pii OR manage)
CREATE POLICY "emp_attendance_profiles_select_pii" ON public.employee_attendance_profiles
  FOR SELECT TO authenticated
  USING (
    company_id = private.current_company_id()
    AND (
      employee_id = private.current_employee_id()
      OR private.has_permission('attendance', 'view_pii')
      OR private.has_permission('attendance', 'manage')
    )
  );

CREATE POLICY "emp_attendance_profiles_insert_manage" ON public.employee_attendance_profiles
  FOR INSERT TO authenticated
  WITH CHECK (
    company_id = private.current_company_id()
    AND private.has_permission('attendance', 'manage')
    AND EXISTS (
      SELECT 1 FROM public.employees e
      WHERE e.id = employee_id AND e.company_id = private.current_company_id()
    )
  );

CREATE POLICY "emp_attendance_profiles_update_manage" ON public.employee_attendance_profiles
  FOR UPDATE TO authenticated
  USING (
    company_id = private.current_company_id()
    AND private.has_permission('attendance', 'manage')
  )
  WITH CHECK (
    company_id = private.current_company_id()
    AND private.has_permission('attendance', 'manage')
    AND EXISTS (
      SELECT 1 FROM public.employees e
      WHERE e.id = employee_id AND e.company_id = private.current_company_id()
    )
  );

CREATE POLICY "emp_attendance_profiles_delete_manage" ON public.employee_attendance_profiles
  FOR DELETE TO authenticated
  USING (
    company_id = private.current_company_id()
    AND private.has_permission('attendance', 'manage')
  );

-- attendance_days (no DELETE policy for authenticated)
CREATE POLICY "attendance_days_select_scoped" ON public.attendance_days
  FOR SELECT TO authenticated
  USING (
    company_id = private.current_company_id()
    AND (
      employee_id = private.current_employee_id()
      OR private.has_permission('attendance', 'view_all')
      OR private.has_permission('attendance', 'manage')
      OR (
        private.has_permission('attendance', 'view_team')
        AND EXISTS (
          SELECT 1 FROM public.employees e
          WHERE e.id = employee_id
            AND e.company_id = private.current_company_id()
            AND e.reporting_manager_id = private.current_employee_id()
            AND e.deleted_at IS NULL
        )
      )
    )
  );

CREATE POLICY "attendance_days_insert_manage_or_self" ON public.attendance_days
  FOR INSERT TO authenticated
  WITH CHECK (
    company_id = private.current_company_id()
    AND (
      (
        private.has_permission('attendance', 'manage')
        AND EXISTS (
          SELECT 1 FROM public.employees e
          WHERE e.id = employee_id AND e.company_id = private.current_company_id()
        )
      )
      OR (
        employee_id = private.current_employee_id()
        AND private.has_permission('attendance', 'punch')
        AND status NOT IN ('paid_leave', 'unpaid_leave', 'holiday', 'week_off')
        AND leave_portion = 'none'
        AND leave_pay_type IS NULL
        AND is_manual_override = false
        AND override_reason IS NULL
        AND overridden_by IS NULL
        AND overridden_at IS NULL
        AND source_leave_request_id IS NULL
      )
    )
  );

CREATE POLICY "attendance_days_update_manage_or_self" ON public.attendance_days
  FOR UPDATE TO authenticated
  USING (
    company_id = private.current_company_id()
    AND (
      private.has_permission('attendance', 'manage')
      OR (
        employee_id = private.current_employee_id()
        AND private.has_permission('attendance', 'punch')
      )
    )
  )
  WITH CHECK (
    company_id = private.current_company_id()
    AND (
      (
        private.has_permission('attendance', 'manage')
        AND EXISTS (
          SELECT 1 FROM public.employees e
          WHERE e.id = employee_id AND e.company_id = private.current_company_id()
        )
      )
      OR (
        employee_id = private.current_employee_id()
        AND private.has_permission('attendance', 'punch')
      )
    )
  );

-- Guard self-updates on attendance_days against tampering with override/leave fields.
-- SECURITY INVOKER so current_user is 'authenticated' for direct REST writes and
-- the owner role inside SECURITY DEFINER RPCs (decide_leave_request / decide_attendance_regularization).
CREATE OR REPLACE FUNCTION private.guard_attendance_day_self_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF current_user IN ('authenticated', 'anon')
     AND NOT private.has_permission('attendance', 'manage') THEN
    IF OLD.employee_id IS DISTINCT FROM private.current_employee_id() THEN
      RAISE EXCEPTION 'Only attendance managers can modify other employees'' attendance rows';
    END IF;
    IF OLD.is_manual_override = true THEN
      RAISE EXCEPTION 'Cannot modify a manually overridden attendance day';
    END IF;
    IF NEW.status IS DISTINCT FROM OLD.status
       AND (
         NEW.status IN ('paid_leave', 'unpaid_leave', 'holiday', 'week_off')
         OR OLD.status IN ('paid_leave', 'unpaid_leave', 'holiday', 'week_off')
       ) THEN
      RAISE EXCEPTION 'You do not have permission to change leave, holiday, or week-off status';
    END IF;
    IF NEW.company_id IS DISTINCT FROM OLD.company_id
       OR NEW.employee_id IS DISTINCT FROM OLD.employee_id
       OR NEW.attendance_date IS DISTINCT FROM OLD.attendance_date
       OR NEW.computed_status IS DISTINCT FROM OLD.computed_status
       OR NEW.is_manual_override IS DISTINCT FROM OLD.is_manual_override
       OR NEW.override_reason IS DISTINCT FROM OLD.override_reason
       OR NEW.overridden_by IS DISTINCT FROM OLD.overridden_by
       OR NEW.overridden_at IS DISTINCT FROM OLD.overridden_at
       OR NEW.source_leave_request_id IS DISTINCT FROM OLD.source_leave_request_id
       OR NEW.leave_portion IS DISTINCT FROM OLD.leave_portion
       OR NEW.leave_pay_type IS DISTINCT FROM OLD.leave_pay_type THEN
      RAISE EXCEPTION 'You do not have permission to modify override or leave fields on attendance days';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER trg_guard_attendance_day_self_update
  BEFORE UPDATE ON public.attendance_days
  FOR EACH ROW
  EXECUTE FUNCTION private.guard_attendance_day_self_update();

-- location_checkpoints (append-only: NO UPDATE or DELETE policies for authenticated)
CREATE POLICY "location_checkpoints_select_scoped" ON public.location_checkpoints
  FOR SELECT TO authenticated
  USING (
    company_id = private.current_company_id()
    AND (
      employee_id = private.current_employee_id()
      OR private.has_permission('attendance', 'view_all')
      OR private.has_permission('attendance', 'manage')
      OR (
        private.has_permission('attendance', 'view_team')
        AND EXISTS (
          SELECT 1 FROM public.employees e
          WHERE e.id = employee_id
            AND e.company_id = private.current_company_id()
            AND e.reporting_manager_id = private.current_employee_id()
            AND e.deleted_at IS NULL
        )
      )
    )
  );

CREATE POLICY "location_checkpoints_insert_self" ON public.location_checkpoints
  FOR INSERT TO authenticated
  WITH CHECK (
    company_id = private.current_company_id()
    AND employee_id = private.current_employee_id()
    AND private.has_permission('attendance', 'punch')
    AND (
      selfie_storage_path IS NULL
      OR (
        selfie_storage_path LIKE (
          private.current_company_id()::text || '/' || private.current_employee_id()::text || '/%'
        )
        AND selfie_storage_path NOT LIKE '%..%'
      )
    )
    AND verification_status = 'not_checked'
    AND verification_score IS NULL
    AND (
      attendance_day_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.attendance_days ad
        WHERE ad.id = attendance_day_id
          AND ad.company_id = private.current_company_id()
          AND ad.employee_id = private.current_employee_id()
      )
    )
    AND (
      matched_customer_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.customers c
        WHERE c.id = matched_customer_id
          AND c.company_id = private.current_company_id()
      )
    )
    AND (
      matched_customer_location_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.customer_locations cl
        WHERE cl.id = matched_customer_location_id
          AND cl.company_id = private.current_company_id()
      )
    )
    AND (
      service_visit_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.service_visits sv
        WHERE sv.id = service_visit_id
          AND sv.company_id = private.current_company_id()
      )
    )
    AND (
      calendar_event_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.calendar_events ce
        WHERE ce.id = calendar_event_id
          AND ce.company_id = private.current_company_id()
      )
    )
  );

-- Enforce PII restriction at the DB boundary for distance_from_home_m and selfie_storage_path.
-- Revoke table-level SELECT (PostgreSQL ignores column REVOKE when table-level SELECT is held)
-- and grant SELECT only on the 26 non-PII columns; INSERT remains intact on all columns.
REVOKE SELECT ON public.location_checkpoints FROM PUBLIC, anon, authenticated;
GRANT SELECT (
  id, company_id, employee_id, attendance_day_id, attendance_date,
  checkpoint_type, source, captured_at, server_received_at,
  lat, lng, accuracy_m, distance_from_office_m,
  matched_customer_id, matched_customer_location_id, matched_distance_m,
  service_visit_id, calendar_event_id, label,
  verification_status, verification_score, geofence_result, flags,
  client_sync_id, notes, created_at
) ON public.location_checkpoints TO authenticated;

CREATE OR REPLACE FUNCTION public.get_checkpoint_pii(
  p_checkpoint_ids UUID[]
)
RETURNS TABLE (
  id UUID,
  distance_from_home_m NUMERIC(10,2),
  selfie_storage_path TEXT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT lc.id, lc.distance_from_home_m, lc.selfie_storage_path
  FROM public.location_checkpoints lc
  WHERE lc.company_id = private.current_company_id()
    AND lc.id = ANY(COALESCE(p_checkpoint_ids, ARRAY[]::uuid[]))
    AND (
      lc.employee_id = private.current_employee_id()
      OR private.has_permission('attendance', 'view_pii')
    );
$$;

REVOKE ALL ON FUNCTION public.get_checkpoint_pii(UUID[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_checkpoint_pii(UUID[]) TO authenticated;

-- company_holidays
CREATE POLICY "company_holidays_select_company" ON public.company_holidays
  FOR SELECT TO authenticated
  USING (company_id = private.current_company_id());

CREATE POLICY "company_holidays_insert_manage" ON public.company_holidays
  FOR INSERT TO authenticated
  WITH CHECK (
    company_id = private.current_company_id()
    AND private.has_permission('attendance', 'manage')
  );

CREATE POLICY "company_holidays_update_manage" ON public.company_holidays
  FOR UPDATE TO authenticated
  USING (
    company_id = private.current_company_id()
    AND private.has_permission('attendance', 'manage')
  )
  WITH CHECK (
    company_id = private.current_company_id()
    AND private.has_permission('attendance', 'manage')
  );

CREATE POLICY "company_holidays_delete_manage" ON public.company_holidays
  FOR DELETE TO authenticated
  USING (
    company_id = private.current_company_id()
    AND private.has_permission('attendance', 'manage')
  );

-- leave_requests (no DELETE policy; cancel instead)
CREATE POLICY "leave_requests_select_scoped" ON public.leave_requests
  FOR SELECT TO authenticated
  USING (
    company_id = private.current_company_id()
    AND (
      employee_id = private.current_employee_id()
      OR private.has_permission('attendance', 'view_all')
      OR private.has_permission('attendance', 'manage')
      OR (
        (
          private.has_permission('attendance', 'view_team')
          OR private.has_permission('attendance', 'approve')
        )
        AND EXISTS (
          SELECT 1 FROM public.employees e
          WHERE e.id = employee_id
            AND e.company_id = private.current_company_id()
            AND e.reporting_manager_id = private.current_employee_id()
            AND e.deleted_at IS NULL
        )
      )
    )
  );

CREATE POLICY "leave_requests_insert_self" ON public.leave_requests
  FOR INSERT TO authenticated
  WITH CHECK (
    company_id = private.current_company_id()
    AND employee_id = private.current_employee_id()
    AND status = 'pending'
    AND approval_request_id IS NULL
    AND unavailability_id IS NULL
    AND decided_by IS NULL
    AND decided_at IS NULL
  );

CREATE POLICY "leave_requests_update_self_or_approver" ON public.leave_requests
  FOR UPDATE TO authenticated
  USING (
    company_id = private.current_company_id()
    AND status = 'pending'
    AND (
      employee_id = private.current_employee_id()
      OR (
        private.has_permission('attendance', 'approve')
        AND (
          private.has_permission('attendance', 'view_all')
          OR private.has_permission('attendance', 'manage')
          OR EXISTS (
            SELECT 1 FROM public.employees e
            WHERE e.id = employee_id
              AND e.company_id = private.current_company_id()
              AND e.reporting_manager_id = private.current_employee_id()
              AND e.deleted_at IS NULL
          )
        )
      )
    )
  )
  WITH CHECK (
    company_id = private.current_company_id()
    AND status IN ('pending', 'cancelled')
    AND (
      employee_id = private.current_employee_id()
      OR (
        private.has_permission('attendance', 'approve')
        AND (
          private.has_permission('attendance', 'view_all')
          OR private.has_permission('attendance', 'manage')
          OR EXISTS (
            SELECT 1 FROM public.employees e
            WHERE e.id = employee_id
              AND e.company_id = private.current_company_id()
              AND e.reporting_manager_id = private.current_employee_id()
              AND e.deleted_at IS NULL
          )
        )
      )
    )
  );

-- Guard leave_requests against self-approval, confused-deputy linking, and direct PostgREST decisions.
-- SECURITY INVOKER so current_user is 'authenticated' for direct REST writes and
-- the owner role inside SECURITY DEFINER RPCs (decide_leave_request).
CREATE OR REPLACE FUNCTION private.guard_leave_request_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_emp_id UUID;
  v_is_approver BOOLEAN;
  v_is_initial_approval_link BOOLEAN;
BEGIN
  v_emp_id := private.current_employee_id();

  IF (OLD.employee_id = v_emp_id OR NEW.employee_id = v_emp_id)
     AND NEW.status IN ('approved', 'rejected') THEN
    RAISE EXCEPTION 'You cannot approve or reject your own leave request';
  END IF;

  IF current_user IN ('authenticated', 'anon') THEN
    IF OLD.status <> 'pending' THEN
      RAISE EXCEPTION 'Only pending leave requests can be modified directly';
    END IF;

    v_is_approver := private.has_permission('attendance', 'approve')
      AND (
        private.has_permission('attendance', 'view_all')
        OR private.has_permission('attendance', 'manage')
        OR EXISTS (
          SELECT 1 FROM public.employees e
          WHERE e.id = OLD.employee_id
            AND e.company_id = OLD.company_id
            AND e.reporting_manager_id = v_emp_id
            AND e.deleted_at IS NULL
        )
      );

    -- Allow one-time link of approval_request_id to the matching pending approval_requests row
    v_is_initial_approval_link :=
      OLD.employee_id = v_emp_id
      AND NEW.status = 'pending'
      AND OLD.approval_request_id IS NULL
      AND NEW.approval_request_id IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM public.approval_requests ar
        WHERE ar.id = NEW.approval_request_id
          AND ar.company_id = OLD.company_id
          AND ar.request_type = 'leave_request'
          AND ar.entity_type = 'leave_request'
          AND ar.entity_id = OLD.id
          AND ar.requested_by = OLD.employee_id
          AND ar.status = 'pending'
      );

    IF NEW.status IN ('approved', 'rejected') THEN
      RAISE EXCEPTION 'Leave decisions must be submitted through decide_leave_request';
    END IF;

    IF NOT v_is_initial_approval_link THEN
      IF NEW.status <> 'cancelled' THEN
        RAISE EXCEPTION 'Direct updates to leave requests may only cancel pending requests';
      END IF;
      IF NOT v_is_approver AND OLD.employee_id IS DISTINCT FROM v_emp_id THEN
        RAISE EXCEPTION 'Only the requester or an authorized approver can cancel this leave request';
      END IF;
    END IF;

    IF NEW.company_id IS DISTINCT FROM OLD.company_id
       OR NEW.employee_id IS DISTINCT FROM OLD.employee_id
       OR NEW.leave_type IS DISTINCT FROM OLD.leave_type
       OR NEW.start_date IS DISTINCT FROM OLD.start_date
       OR NEW.end_date IS DISTINCT FROM OLD.end_date
       OR NEW.is_half_day IS DISTINCT FROM OLD.is_half_day
       OR NEW.half_day_period IS DISTINCT FROM OLD.half_day_period
       OR NEW.days_count IS DISTINCT FROM OLD.days_count
       OR NEW.reason IS DISTINCT FROM OLD.reason
       OR (NOT v_is_initial_approval_link AND NEW.approval_request_id IS DISTINCT FROM OLD.approval_request_id)
       OR NEW.unavailability_id IS DISTINCT FROM OLD.unavailability_id
       OR NEW.decided_by IS DISTINCT FROM OLD.decided_by
       OR NEW.decision_note IS DISTINCT FROM OLD.decision_note
       OR NEW.decided_at IS DISTINCT FROM OLD.decided_at THEN
      RAISE EXCEPTION 'Immutable leave request fields cannot be modified directly';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER trg_guard_leave_request_update
  BEFORE UPDATE ON public.leave_requests
  FOR EACH ROW
  EXECUTE FUNCTION private.guard_leave_request_update();

-- leave_balances
CREATE POLICY "leave_balances_select_scoped" ON public.leave_balances
  FOR SELECT TO authenticated
  USING (
    company_id = private.current_company_id()
    AND (
      employee_id = private.current_employee_id()
      OR private.has_permission('attendance', 'view_all')
      OR private.has_permission('attendance', 'manage')
      OR (
        (
          private.has_permission('attendance', 'view_team')
          OR private.has_permission('attendance', 'approve')
        )
        AND EXISTS (
          SELECT 1 FROM public.employees e
          WHERE e.id = employee_id
            AND e.company_id = private.current_company_id()
            AND e.reporting_manager_id = private.current_employee_id()
            AND e.deleted_at IS NULL
        )
      )
    )
  );

CREATE POLICY "leave_balances_insert_manage" ON public.leave_balances
  FOR INSERT TO authenticated
  WITH CHECK (
    company_id = private.current_company_id()
    AND private.has_permission('attendance', 'manage')
    AND EXISTS (
      SELECT 1 FROM public.employees e
      WHERE e.id = employee_id AND e.company_id = private.current_company_id()
    )
  );

CREATE POLICY "leave_balances_update_manage" ON public.leave_balances
  FOR UPDATE TO authenticated
  USING (
    company_id = private.current_company_id()
    AND private.has_permission('attendance', 'manage')
  )
  WITH CHECK (
    company_id = private.current_company_id()
    AND private.has_permission('attendance', 'manage')
    AND EXISTS (
      SELECT 1 FROM public.employees e
      WHERE e.id = employee_id AND e.company_id = private.current_company_id()
    )
  );

CREATE POLICY "leave_balances_delete_manage" ON public.leave_balances
  FOR DELETE TO authenticated
  USING (
    company_id = private.current_company_id()
    AND private.has_permission('attendance', 'manage')
  );

-- =============================================================================
-- 5. Widen approval_requests & Update Approver RLS / Guard / Lookup Helpers
-- =============================================================================

ALTER TABLE public.approval_requests
  DROP CONSTRAINT IF EXISTS approval_requests_request_type_check;

ALTER TABLE public.approval_requests
  ADD CONSTRAINT approval_requests_request_type_check
  CHECK (request_type IN (
    'conflict_override',
    'assignment_approval',
    'record_change',
    'admin_action',
    'leave_request',
    'attendance_regularization'
  ));

DROP POLICY IF EXISTS "approval_requests_update_approver" ON public.approval_requests;
CREATE POLICY "approval_requests_update_approver" ON public.approval_requests
  FOR UPDATE TO authenticated
  USING (
    company_id = private.current_company_id()
    AND (
      requested_by = private.current_employee_id()
      OR (
        request_type NOT IN ('leave_request', 'attendance_regularization')
        AND private.has_permission('admin', 'approve')
      )
      OR (
        request_type IN ('leave_request', 'attendance_regularization')
        AND private.has_permission('attendance', 'approve')
        AND (
          private.has_permission('attendance', 'view_all')
          OR private.has_permission('attendance', 'manage')
          OR EXISTS (
            SELECT 1 FROM public.employees e
            WHERE e.id = requested_by
              AND e.company_id = private.current_company_id()
              AND e.reporting_manager_id = private.current_employee_id()
              AND e.deleted_at IS NULL
          )
        )
      )
    )
  )
  WITH CHECK (
    company_id = private.current_company_id()
    AND (
      requested_by = private.current_employee_id()
      OR (
        request_type NOT IN ('leave_request', 'attendance_regularization')
        AND private.has_permission('admin', 'approve')
      )
      OR (
        request_type IN ('leave_request', 'attendance_regularization')
        AND private.has_permission('attendance', 'approve')
        AND (
          private.has_permission('attendance', 'view_all')
          OR private.has_permission('attendance', 'manage')
          OR EXISTS (
            SELECT 1 FROM public.employees e
            WHERE e.id = requested_by
              AND e.company_id = private.current_company_id()
              AND e.reporting_manager_id = private.current_employee_id()
              AND e.deleted_at IS NULL
          )
        )
      )
    )
  );

-- Update guard_approval_request_update (from 0014) to honor attendance.approve
-- for leave_request and attendance_regularization, forbid self-approval, allow the
-- narrow approved->cancelled leave sync for attendance.manage, and route direct
-- authenticated decisions through the atomic RPCs.
-- SECURITY INVOKER so current_user is 'authenticated' for direct PostgREST writes
-- and the owner role inside SECURITY DEFINER RPCs.
CREATE OR REPLACE FUNCTION private.guard_approval_request_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_emp_id UUID;
  v_is_attendance_type BOOLEAN;
  v_has_attendance_approver BOOLEAN;
  v_is_leave_cancel_by_manager BOOLEAN;
BEGIN
  IF (SELECT auth.uid()) IS NOT NULL THEN
    v_emp_id := private.current_employee_id();
    v_is_attendance_type := OLD.request_type IN ('leave_request', 'attendance_regularization');

    IF v_is_attendance_type THEN
      IF (OLD.requested_by = v_emp_id OR NEW.requested_by = v_emp_id)
         AND NEW.status IN ('approved', 'rejected') THEN
        RAISE EXCEPTION 'You cannot approve or reject your own request';
      END IF;

      v_has_attendance_approver := private.has_permission('attendance', 'approve')
        AND (
          private.has_permission('attendance', 'view_all')
          OR private.has_permission('attendance', 'manage')
          OR EXISTS (
            SELECT 1 FROM public.employees e
            WHERE e.id = OLD.requested_by
              AND e.company_id = OLD.company_id
              AND e.reporting_manager_id = v_emp_id
              AND e.deleted_at IS NULL
          )
        );

      v_is_leave_cancel_by_manager :=
        OLD.request_type = 'leave_request'
        AND OLD.status = 'approved'
        AND NEW.status = 'cancelled'
        AND private.has_permission('attendance', 'manage');

      IF current_user IN ('authenticated', 'anon') THEN
        IF NEW.status IN ('approved', 'rejected') THEN
          RAISE EXCEPTION 'Leave and attendance regularization decisions must be submitted through the atomic decision RPC';
        END IF;

        IF OLD.status <> 'pending' THEN
          RAISE EXCEPTION 'Only pending attendance approval requests can be modified directly';
        END IF;
        IF NEW.status <> 'cancelled' THEN
          RAISE EXCEPTION 'Direct updates to attendance approval requests may only cancel pending requests';
        END IF;
        IF NOT v_has_attendance_approver
           AND OLD.requested_by IS DISTINCT FROM v_emp_id THEN
          RAISE EXCEPTION 'Only authorized approvers or the requester can cancel this request';
        END IF;

        IF NEW.company_id IS DISTINCT FROM OLD.company_id
           OR NEW.request_type IS DISTINCT FROM OLD.request_type
           OR NEW.entity_type IS DISTINCT FROM OLD.entity_type
           OR NEW.entity_id IS DISTINCT FROM OLD.entity_id
           OR NEW.requested_by IS DISTINCT FROM OLD.requested_by
           OR NEW.payload IS DISTINCT FROM OLD.payload
           OR NEW.reason IS DISTINCT FROM OLD.reason
           OR (
             NOT v_has_attendance_approver
             AND NEW.approver_id IS DISTINCT FROM OLD.approver_id
           ) THEN
          RAISE EXCEPTION 'Immutable approval request fields cannot be modified';
        END IF;
      ELSE
        -- Inside SECURITY DEFINER RPCs (decide_leave_request / decide_attendance_regularization)
        IF NOT (
          OLD.status = 'pending'
          OR (OLD.request_type = 'leave_request' AND OLD.status = 'approved' AND NEW.status = 'cancelled')
        ) THEN
          RAISE EXCEPTION 'Invalid approval request status transition from % to %', OLD.status, NEW.status;
        END IF;

        IF NOT v_is_leave_cancel_by_manager
           AND NOT v_has_attendance_approver THEN
          IF OLD.requested_by IS DISTINCT FROM v_emp_id
             OR OLD.status <> 'pending'
             OR NEW.status <> 'cancelled' THEN
            RAISE EXCEPTION 'Only authorized approvers can modify this request';
          END IF;
        END IF;

        IF NEW.company_id IS DISTINCT FROM OLD.company_id
           OR NEW.request_type IS DISTINCT FROM OLD.request_type
           OR NEW.entity_type IS DISTINCT FROM OLD.entity_type
           OR NEW.entity_id IS DISTINCT FROM OLD.entity_id
           OR NEW.requested_by IS DISTINCT FROM OLD.requested_by
           OR NEW.payload IS DISTINCT FROM OLD.payload
           OR NEW.reason IS DISTINCT FROM OLD.reason THEN
          RAISE EXCEPTION 'Approvers cannot alter immutable request fields';
        END IF;
      END IF;
    ELSE
      -- Legacy request types preserve migration 0014 behavior and block type smuggling
      IF NEW.request_type IN ('leave_request', 'attendance_regularization') THEN
        RAISE EXCEPTION 'Cannot reclassify legacy approval request to %', NEW.request_type;
      END IF;

      IF NOT private.has_permission('admin', 'approve') THEN
        IF OLD.requested_by IS DISTINCT FROM v_emp_id THEN
          RAISE EXCEPTION 'Only authorized approvers can modify this request';
        END IF;
        IF OLD.status <> 'pending' OR NEW.status <> 'cancelled' THEN
          RAISE EXCEPTION 'Requesters may only cancel their own pending approval requests';
        END IF;
        IF NEW.company_id IS DISTINCT FROM OLD.company_id
           OR NEW.request_type IS DISTINCT FROM OLD.request_type
           OR NEW.entity_type IS DISTINCT FROM OLD.entity_type
           OR NEW.entity_id IS DISTINCT FROM OLD.entity_id
           OR NEW.requested_by IS DISTINCT FROM OLD.requested_by
           OR NEW.payload IS DISTINCT FROM OLD.payload
           OR NEW.reason IS DISTINCT FROM OLD.reason
           OR NEW.approver_id IS DISTINCT FROM OLD.approver_id THEN
          RAISE EXCEPTION 'Requesters cannot alter approval fields or assign approvers';
        END IF;
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- Replace 0-arg list_company_approver_ids (from 0013) with optional p_request_type.
-- For leave_request / attendance_regularization, return only company-wide
-- attendance.approve + (attendance.view_all OR attendance.manage) holders.
-- Legacy types keep admin.approve behavior unchanged.
DROP FUNCTION IF EXISTS public.list_company_approver_ids();

CREATE OR REPLACE FUNCTION public.list_company_approver_ids(
  p_request_type TEXT DEFAULT NULL
)
RETURNS UUID[]
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  WITH employee_effective_perms AS (
    SELECT DISTINCT e.id AS employee_id, p.module, p.action
    FROM public.employees e
    JOIN public.employee_roles er ON er.employee_id = e.id
    JOIN public.role_permissions rp ON rp.role_id = er.role_id
    JOIN public.permissions p ON p.id = rp.permission_id
    WHERE e.company_id = private.current_company_id()
      AND e.status = 'active'
      AND e.deleted_at IS NULL
      AND NOT EXISTS (
        SELECT 1 FROM public.employee_permission_overrides epo
        WHERE epo.employee_id = e.id
          AND epo.permission_id = p.id
          AND epo.effect = 'deny'
      )
    UNION
    SELECT DISTINCT e.id AS employee_id, p.module, p.action
    FROM public.employees e
    JOIN public.employee_permission_overrides epo ON epo.employee_id = e.id
    JOIN public.permissions p ON p.id = epo.permission_id
    WHERE e.company_id = private.current_company_id()
      AND e.status = 'active'
      AND e.deleted_at IS NULL
      AND epo.effect = 'allow'
  )
  SELECT COALESCE(array_agg(DISTINCT ep.employee_id), '{}'::uuid[])
  FROM employee_effective_perms ep
  WHERE (
    (
      p_request_type IS NULL
      OR p_request_type NOT IN ('leave_request', 'attendance_regularization')
    )
    AND ep.module = 'admin'
    AND ep.action = 'approve'
  )
  OR (
    p_request_type IN ('leave_request', 'attendance_regularization')
    AND ep.module = 'attendance'
    AND ep.action = 'approve'
    AND EXISTS (
      SELECT 1 FROM employee_effective_perms scope_ep
      WHERE scope_ep.employee_id = ep.employee_id
        AND scope_ep.module = 'attendance'
        AND scope_ep.action IN ('view_all', 'manage')
    )
  );
$$;

REVOKE ALL ON FUNCTION public.list_company_approver_ids(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_company_approver_ids(TEXT) TO authenticated;

-- =============================================================================
-- 6. Tighten employee_unavailability RLS (prevent self-writing type = 'leave')
--    Replaces the split policies added in 0017_advisor_hardening_and_share_rpc_lockdown.sql
-- =============================================================================

DROP POLICY IF EXISTS unavailability_insert_admin_or_self ON public.employee_unavailability;
DROP POLICY IF EXISTS unavailability_update_admin_or_self ON public.employee_unavailability;
DROP POLICY IF EXISTS unavailability_delete_admin_or_self ON public.employee_unavailability;

CREATE POLICY unavailability_insert_admin_or_self ON public.employee_unavailability
  FOR INSERT TO authenticated
  WITH CHECK (
    company_id = private.current_company_id()
    AND (
      private.has_permission('admin', 'edit')
      OR private.has_permission('attendance', 'manage')
      OR (employee_id = private.current_employee_id() AND type <> 'leave')
    )
  );

CREATE POLICY unavailability_update_admin_or_self ON public.employee_unavailability
  FOR UPDATE TO authenticated
  USING (
    company_id = private.current_company_id()
    AND (
      private.has_permission('admin', 'edit')
      OR private.has_permission('attendance', 'manage')
      OR (employee_id = private.current_employee_id() AND type <> 'leave')
    )
  )
  WITH CHECK (
    company_id = private.current_company_id()
    AND (
      private.has_permission('admin', 'edit')
      OR private.has_permission('attendance', 'manage')
      OR (employee_id = private.current_employee_id() AND type <> 'leave')
    )
  );

CREATE POLICY unavailability_delete_admin_or_self ON public.employee_unavailability
  FOR DELETE TO authenticated
  USING (
    company_id = private.current_company_id()
    AND (
      private.has_permission('admin', 'edit')
      OR private.has_permission('attendance', 'manage')
      OR (employee_id = private.current_employee_id() AND type <> 'leave')
    )
  );

-- =============================================================================
-- 7. Atomic Decision RPCs (SECURITY DEFINER, SET search_path = '')
-- =============================================================================

CREATE OR REPLACE FUNCTION public.decide_leave_request(
  p_leave_request_id UUID,
  p_decision TEXT,
  p_decision_note TEXT DEFAULT NULL
)
RETURNS public.leave_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_company_id UUID;
  v_actor_id UUID;
  v_now TIMESTAMPTZ := timezone('utc', now());
  v_note TEXT;
  v_lr public.leave_requests%ROWTYPE;
  v_updated public.leave_requests%ROWTYPE;
  v_is_company_approver BOOLEAN;
  v_is_direct_report_approver BOOLEAN;
  v_tz TEXT;
  v_working_hours JSONB;
  v_policy_quota JSONB;
  v_date DATE;
  v_weekday TEXT;
  v_day_cfg JSONB;
  v_is_working_day BOOLEAN;
  v_is_holiday BOOLEAN;
  v_start_at TIMESTAMPTZ;
  v_end_at TIMESTAMPTZ;
  v_shift_start_ts TIMESTAMPTZ;
  v_shift_end_ts TIMESTAMPTZ;
  v_midpoint_ts TIMESTAMPTZ;
  v_start_text TEXT;
  v_end_text TEXT;
  v_unavail_id UUID;
  v_pay_type TEXT;
  v_leave_portion TEXT;
  v_leave_status TEXT;
  v_year SMALLINT;
  v_year_days NUMERIC(5,1);
  v_year_rec RECORD;
BEGIN
  v_company_id := private.current_company_id();
  v_actor_id := private.current_employee_id();

  IF v_company_id IS NULL OR v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF p_decision IS NULL OR p_decision NOT IN ('approved', 'rejected', 'cancelled') THEN
    RAISE EXCEPTION 'Decision must be approved, rejected, or cancelled';
  END IF;

  v_note := NULLIF(trim(COALESCE(p_decision_note, '')), '');

  SELECT * INTO v_lr
  FROM public.leave_requests
  WHERE id = p_leave_request_id
    AND company_id = v_company_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Leave request not found';
  END IF;

  v_is_company_approver := private.has_permission('attendance', 'approve')
    AND (
      private.has_permission('attendance', 'view_all')
      OR private.has_permission('attendance', 'manage')
    );

  v_is_direct_report_approver := private.has_permission('attendance', 'approve')
    AND EXISTS (
      SELECT 1 FROM public.employees e
      WHERE e.id = v_lr.employee_id
        AND e.company_id = v_company_id
        AND e.reporting_manager_id = v_actor_id
        AND e.deleted_at IS NULL
    );

  IF p_decision IN ('approved', 'rejected') THEN
    IF v_lr.status <> 'pending' THEN
      RAISE EXCEPTION 'Leave request has already been %', v_lr.status;
    END IF;
    IF v_lr.employee_id = v_actor_id THEN
      RAISE EXCEPTION 'You cannot approve or reject your own leave request';
    END IF;
    IF NOT v_is_company_approver AND NOT v_is_direct_report_approver THEN
      RAISE EXCEPTION 'Permission denied to decide this leave request';
    END IF;
  ELSE
    -- p_decision = 'cancelled'
    IF v_lr.status IN ('rejected', 'cancelled') THEN
      RAISE EXCEPTION 'Leave request has already been %', v_lr.status;
    END IF;
    IF v_lr.status = 'pending' THEN
      IF v_lr.employee_id <> v_actor_id
         AND NOT v_is_company_approver
         AND NOT v_is_direct_report_approver THEN
        RAISE EXCEPTION 'Permission denied to cancel this leave request';
      END IF;
    ELSE
      -- Cancelling an already-approved leave requires approver or attendance.manage
      IF NOT v_is_company_approver
         AND NOT v_is_direct_report_approver
         AND NOT private.has_permission('attendance', 'manage') THEN
        RAISE EXCEPTION 'Permission denied to cancel an approved leave request';
      END IF;
    END IF;
  END IF;

  -- Load company timezone, employee effective working hours, and default annual leave quota
  SELECT c.timezone, COALESCE(e.working_hours_override, c.working_hours)
  INTO v_tz, v_working_hours
  FROM public.employees e
  JOIN public.companies c ON c.id = e.company_id
  WHERE e.id = v_lr.employee_id
    AND e.company_id = v_company_id;

  v_tz := COALESCE(NULLIF(v_tz, ''), 'Asia/Kolkata');

  SELECT ap.default_annual_leave_quota
  INTO v_policy_quota
  FROM public.attendance_policies ap
  WHERE ap.company_id = v_company_id;

  v_policy_quota := COALESCE(v_policy_quota, '{"casual": 12, "sick": 6, "earned": 12}'::jsonb);

  IF p_decision = 'approved' THEN
    -- Compute unavailability window in company timezone
    IF v_lr.is_half_day THEN
      v_weekday := trim(lower(to_char(v_lr.start_date, 'FMDay')));
      v_day_cfg := v_working_hours -> v_weekday;
      v_start_text := COALESCE(NULLIF(v_day_cfg ->> 'start', ''), '09:30');
      v_end_text := COALESCE(NULLIF(v_day_cfg ->> 'end', ''), '18:30');

      v_shift_start_ts := (v_lr.start_date + v_start_text::TIME) AT TIME ZONE v_tz;
      v_shift_end_ts := (v_lr.start_date + v_end_text::TIME) AT TIME ZONE v_tz;
      IF v_shift_end_ts <= v_shift_start_ts THEN
        v_shift_start_ts := (v_lr.start_date + TIME '09:30') AT TIME ZONE v_tz;
        v_shift_end_ts := (v_lr.start_date + TIME '18:30') AT TIME ZONE v_tz;
      END IF;

      v_midpoint_ts := v_shift_start_ts + ((v_shift_end_ts - v_shift_start_ts) / 2);
      IF v_lr.half_day_period = 'first_half' THEN
        v_start_at := v_shift_start_ts;
        v_end_at := v_midpoint_ts;
      ELSE
        v_start_at := v_midpoint_ts;
        v_end_at := v_shift_end_ts;
      END IF;
    ELSE
      v_start_at := (v_lr.start_date::TIMESTAMP) AT TIME ZONE v_tz;
      v_end_at := ((v_lr.end_date + 1)::TIMESTAMP) AT TIME ZONE v_tz;
    END IF;

    INSERT INTO public.employee_unavailability (
      company_id, employee_id, type, start_at, end_at, reason, approved_by
    ) VALUES (
      v_company_id,
      v_lr.employee_id,
      'leave',
      v_start_at,
      v_end_at,
      v_lr.leave_type || ': ' || v_lr.reason,
      v_actor_id
    )
    RETURNING id INTO v_unavail_id;

    -- Update leave_balances (skip unpaid; allow negative remaining balance)
    IF v_lr.leave_type <> 'unpaid' THEN
      IF EXTRACT(YEAR FROM v_lr.start_date) = EXTRACT(YEAR FROM v_lr.end_date) THEN
        v_year := EXTRACT(YEAR FROM v_lr.start_date)::SMALLINT;
        v_year_days := v_lr.days_count;
        INSERT INTO public.leave_balances (
          company_id, employee_id, year, leave_type, allocated_days, carried_forward_days, used_days
        ) VALUES (
          v_company_id,
          v_lr.employee_id,
          v_year,
          v_lr.leave_type,
          COALESCE((v_policy_quota ->> v_lr.leave_type)::NUMERIC, 0),
          0,
          v_year_days
        )
        ON CONFLICT (company_id, employee_id, year, leave_type)
        DO UPDATE SET used_days = public.leave_balances.used_days + EXCLUDED.used_days;
      ELSE
        FOR v_year_rec IN
          SELECT
            EXTRACT(YEAR FROM d::DATE)::SMALLINT AS yr,
            SUM(CASE WHEN v_lr.is_half_day THEN 0.5 ELSE 1.0 END)::NUMERIC(5,1) AS yr_days
          FROM generate_series(v_lr.start_date, v_lr.end_date, INTERVAL '1 day') AS d
          WHERE COALESCE(
            ((v_working_hours -> trim(lower(to_char(d::DATE, 'FMDay')))) ->> 'enabled')::BOOLEAN,
            trim(lower(to_char(d::DATE, 'FMDay'))) <> 'sunday'
          )
          AND NOT EXISTS (
            SELECT 1 FROM public.company_holidays ch
            WHERE ch.company_id = v_company_id
              AND ch.holiday_date = d::DATE
              AND ch.holiday_type IN ('public', 'company')
              AND ch.is_active = true
          )
          GROUP BY 1
        LOOP
          INSERT INTO public.leave_balances (
            company_id, employee_id, year, leave_type, allocated_days, carried_forward_days, used_days
          ) VALUES (
            v_company_id,
            v_lr.employee_id,
            v_year_rec.yr,
            v_lr.leave_type,
            COALESCE((v_policy_quota ->> v_lr.leave_type)::NUMERIC, 0),
            0,
            v_year_rec.yr_days
          )
          ON CONFLICT (company_id, employee_id, year, leave_type)
          DO UPDATE SET used_days = public.leave_balances.used_days + EXCLUDED.used_days;
        END LOOP;
      END IF;
    END IF;

    -- Upsert attendance_days preserving leave_portion & leave_pay_type
    v_pay_type := CASE WHEN v_lr.leave_type = 'unpaid' THEN 'unpaid' ELSE 'paid' END;
    v_leave_portion := CASE WHEN v_lr.is_half_day THEN v_lr.half_day_period ELSE 'full' END;
    v_leave_status := CASE WHEN v_pay_type = 'unpaid' THEN 'unpaid_leave' ELSE 'paid_leave' END;

    FOR v_date IN
      SELECT d::DATE
      FROM generate_series(v_lr.start_date, v_lr.end_date, INTERVAL '1 day') AS d
    LOOP
      IF NOT v_lr.is_half_day THEN
        v_weekday := trim(lower(to_char(v_date, 'FMDay')));
        v_is_working_day := COALESCE(
          ((v_working_hours -> v_weekday) ->> 'enabled')::BOOLEAN,
          v_weekday <> 'sunday'
        );
        SELECT EXISTS (
          SELECT 1 FROM public.company_holidays ch
          WHERE ch.company_id = v_company_id
            AND ch.holiday_date = v_date
            AND ch.holiday_type IN ('public', 'company')
            AND ch.is_active = true
        ) INTO v_is_holiday;

        IF NOT v_is_working_day OR v_is_holiday THEN
          CONTINUE;
        END IF;
      END IF;

      INSERT INTO public.attendance_days (
        company_id, employee_id, attendance_date, status, computed_status,
        leave_portion, leave_pay_type, source_leave_request_id
      ) VALUES (
        v_company_id, v_lr.employee_id, v_date, v_leave_status, v_leave_status,
        v_leave_portion, v_pay_type, v_lr.id
      )
      ON CONFLICT (company_id, employee_id, attendance_date)
      DO UPDATE SET
        status = CASE
          WHEN public.attendance_days.check_in_at IS NOT NULL THEN public.attendance_days.status
          WHEN public.attendance_days.is_manual_override THEN public.attendance_days.status
          ELSE EXCLUDED.status
        END,
        leave_portion = EXCLUDED.leave_portion,
        leave_pay_type = EXCLUDED.leave_pay_type,
        source_leave_request_id = EXCLUDED.source_leave_request_id,
        is_flagged = CASE
          WHEN public.attendance_days.check_in_at IS NOT NULL AND EXCLUDED.leave_portion = 'full'
            THEN true
          ELSE public.attendance_days.is_flagged
        END,
        flags = CASE
          WHEN public.attendance_days.check_in_at IS NOT NULL
               AND EXCLUDED.leave_portion = 'full'
               AND NOT ('punched_on_leave' = ANY(public.attendance_days.flags))
            THEN array_append(public.attendance_days.flags, 'punched_on_leave')
          ELSE public.attendance_days.flags
        END;
    END LOOP;

    UPDATE public.leave_requests
    SET
      status = 'approved',
      unavailability_id = v_unavail_id,
      decided_by = v_actor_id,
      decision_note = v_note,
      decided_at = v_now
    WHERE id = v_lr.id
    RETURNING * INTO v_updated;

    IF v_lr.approval_request_id IS NOT NULL THEN
      UPDATE public.approval_requests
      SET
        status = 'approved',
        approver_id = v_actor_id,
        decision_note = v_note,
        decided_at = v_now
      WHERE id = v_lr.approval_request_id
        AND company_id = v_company_id
        AND request_type = 'leave_request'
        AND entity_type = 'leave_request'
        AND entity_id = v_lr.id
        AND requested_by = v_lr.employee_id
        AND status = 'pending';
    END IF;

  ELSIF p_decision = 'rejected' THEN
    UPDATE public.leave_requests
    SET
      status = 'rejected',
      decided_by = v_actor_id,
      decision_note = v_note,
      decided_at = v_now
    WHERE id = v_lr.id
    RETURNING * INTO v_updated;

    IF v_lr.approval_request_id IS NOT NULL THEN
      UPDATE public.approval_requests
      SET
        status = 'rejected',
        approver_id = v_actor_id,
        decision_note = v_note,
        decided_at = v_now
      WHERE id = v_lr.approval_request_id
        AND company_id = v_company_id
        AND request_type = 'leave_request'
        AND entity_type = 'leave_request'
        AND entity_id = v_lr.id
        AND requested_by = v_lr.employee_id
        AND status = 'pending';
    END IF;

  ELSE
    -- p_decision = 'cancelled'
    IF v_lr.status = 'approved' THEN
      IF v_lr.unavailability_id IS NOT NULL THEN
        DELETE FROM public.employee_unavailability
        WHERE id = v_lr.unavailability_id
          AND company_id = v_company_id;
      END IF;

      -- Revert leave_balances.used_days (skip unpaid)
      IF v_lr.leave_type <> 'unpaid' THEN
        IF EXTRACT(YEAR FROM v_lr.start_date) = EXTRACT(YEAR FROM v_lr.end_date) THEN
          v_year := EXTRACT(YEAR FROM v_lr.start_date)::SMALLINT;
          UPDATE public.leave_balances
          SET used_days = GREATEST(0, used_days - v_lr.days_count)
          WHERE company_id = v_company_id
            AND employee_id = v_lr.employee_id
            AND year = v_year
            AND leave_type = v_lr.leave_type;
        ELSE
          FOR v_year_rec IN
            SELECT
              EXTRACT(YEAR FROM d::DATE)::SMALLINT AS yr,
              SUM(CASE WHEN v_lr.is_half_day THEN 0.5 ELSE 1.0 END)::NUMERIC(5,1) AS yr_days
            FROM generate_series(v_lr.start_date, v_lr.end_date, INTERVAL '1 day') AS d
            WHERE COALESCE(
              ((v_working_hours -> trim(lower(to_char(d::DATE, 'FMDay')))) ->> 'enabled')::BOOLEAN,
              trim(lower(to_char(d::DATE, 'FMDay'))) <> 'sunday'
            )
            AND NOT EXISTS (
              SELECT 1 FROM public.company_holidays ch
              WHERE ch.company_id = v_company_id
                AND ch.holiday_date = d::DATE
                AND ch.holiday_type IN ('public', 'company')
                AND ch.is_active = true
            )
            GROUP BY 1
          LOOP
            UPDATE public.leave_balances
            SET used_days = GREATEST(0, used_days - v_year_rec.yr_days)
            WHERE company_id = v_company_id
              AND employee_id = v_lr.employee_id
              AND year = v_year_rec.yr
              AND leave_type = v_lr.leave_type;
          END LOOP;
        END IF;
      END IF;

      -- Clear leave metadata from punched/overridden rows; delete pure leave-only rows
      UPDATE public.attendance_days
      SET
        leave_portion = 'none',
        leave_pay_type = NULL,
        source_leave_request_id = NULL,
        flags = array_remove(flags, 'punched_on_leave')
      WHERE company_id = v_company_id
        AND source_leave_request_id = v_lr.id
        AND (check_in_at IS NOT NULL OR is_manual_override = true);

      DELETE FROM public.attendance_days
      WHERE company_id = v_company_id
        AND source_leave_request_id = v_lr.id
        AND check_in_at IS NULL
        AND is_manual_override = false;
    END IF;

    UPDATE public.leave_requests
    SET
      status = 'cancelled',
      unavailability_id = NULL,
      decided_by = CASE WHEN v_lr.employee_id = v_actor_id THEN v_lr.decided_by ELSE v_actor_id END,
      decision_note = COALESCE(v_note, v_lr.decision_note),
      decided_at = CASE WHEN v_lr.employee_id = v_actor_id THEN v_lr.decided_at ELSE v_now END
    WHERE id = v_lr.id
    RETURNING * INTO v_updated;

    IF v_lr.approval_request_id IS NOT NULL THEN
      UPDATE public.approval_requests
      SET
        status = 'cancelled',
        approver_id = CASE WHEN v_lr.employee_id = v_actor_id THEN approver_id ELSE v_actor_id END,
        decision_note = COALESCE(v_note, decision_note),
        decided_at = CASE WHEN v_lr.employee_id = v_actor_id THEN decided_at ELSE v_now END
      WHERE id = v_lr.approval_request_id
        AND company_id = v_company_id
        AND request_type = 'leave_request'
        AND entity_type = 'leave_request'
        AND entity_id = v_lr.id
        AND requested_by = v_lr.employee_id
        AND status IN ('pending', 'approved');
    END IF;
  END IF;

  INSERT INTO public.audit_logs (
    company_id, actor_user_id, actor_employee_id, action, entity_type, entity_id,
    previous_values, new_values, metadata
  ) VALUES (
    v_company_id,
    (SELECT auth.uid()),
    v_actor_id,
    'leave_' || p_decision,
    'leave_request',
    v_lr.id,
    jsonb_build_object('status', v_lr.status, 'unavailability_id', v_lr.unavailability_id),
    jsonb_build_object('status', v_updated.status, 'decision_note', v_updated.decision_note, 'unavailability_id', v_updated.unavailability_id),
    jsonb_build_object(
      'employee_id', v_lr.employee_id,
      'leave_type', v_lr.leave_type,
      'start_date', v_lr.start_date,
      'end_date', v_lr.end_date,
      'days_count', v_lr.days_count
    )
  );

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.decide_leave_request(UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.decide_leave_request(UUID, TEXT, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.decide_attendance_regularization(
  p_approval_request_id UUID,
  p_decision TEXT,
  p_decision_note TEXT DEFAULT NULL
)
RETURNS public.approval_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_company_id UUID;
  v_actor_id UUID;
  v_now TIMESTAMPTZ := timezone('utc', now());
  v_note TEXT;
  v_ar public.approval_requests%ROWTYPE;
  v_updated public.approval_requests%ROWTYPE;
  v_is_company_approver BOOLEAN;
  v_is_direct_report_approver BOOLEAN;
  v_attendance_date DATE;
  v_payload_employee_id UUID;
  v_status TEXT;
  v_leave_portion TEXT;
  v_leave_pay_type TEXT;
  v_is_late BOOLEAN;
  v_is_field_duty BOOLEAN;
  v_check_in_at TIMESTAMPTZ;
  v_check_out_at TIMESTAMPTZ;
  v_worked_minutes INTEGER;
  v_notes TEXT;
  v_existing_day public.attendance_days%ROWTYPE;
  v_day_id UUID;
  v_flags TEXT[];
BEGIN
  v_company_id := private.current_company_id();
  v_actor_id := private.current_employee_id();

  IF v_company_id IS NULL OR v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF p_decision IS NULL OR p_decision NOT IN ('approved', 'rejected', 'cancelled') THEN
    RAISE EXCEPTION 'Decision must be approved, rejected, or cancelled';
  END IF;

  v_note := NULLIF(trim(COALESCE(p_decision_note, '')), '');

  SELECT * INTO v_ar
  FROM public.approval_requests
  WHERE id = p_approval_request_id
    AND company_id = v_company_id
    AND request_type = 'attendance_regularization'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Attendance regularization request not found';
  END IF;

  IF v_ar.status <> 'pending' THEN
    RAISE EXCEPTION 'Attendance regularization request has already been %', v_ar.status;
  END IF;

  v_is_company_approver := private.has_permission('attendance', 'approve')
    AND (
      private.has_permission('attendance', 'view_all')
      OR private.has_permission('attendance', 'manage')
    );

  v_is_direct_report_approver := private.has_permission('attendance', 'approve')
    AND EXISTS (
      SELECT 1 FROM public.employees e
      WHERE e.id = v_ar.requested_by
        AND e.company_id = v_company_id
        AND e.reporting_manager_id = v_actor_id
        AND e.deleted_at IS NULL
    );

  IF p_decision IN ('approved', 'rejected') THEN
    IF v_ar.requested_by = v_actor_id THEN
      RAISE EXCEPTION 'You cannot approve or reject your own regularization request';
    END IF;
    IF NOT v_is_company_approver AND NOT v_is_direct_report_approver THEN
      RAISE EXCEPTION 'Permission denied to decide this regularization request';
    END IF;
  ELSE
    IF v_ar.requested_by <> v_actor_id
       AND NOT v_is_company_approver
       AND NOT v_is_direct_report_approver THEN
      RAISE EXCEPTION 'Permission denied to cancel this regularization request';
    END IF;
  END IF;

  UPDATE public.approval_requests
  SET
    status = p_decision,
    approver_id = CASE WHEN p_decision = 'cancelled' AND v_ar.requested_by = v_actor_id THEN approver_id ELSE v_actor_id END,
    decision_note = v_note,
    decided_at = v_now
  WHERE id = v_ar.id
    AND company_id = v_company_id
    AND status = 'pending'
  RETURNING * INTO v_updated;

  IF p_decision = 'approved' THEN
    IF v_ar.payload ? 'employee_id' AND NULLIF(v_ar.payload ->> 'employee_id', '') IS NOT NULL THEN
      v_payload_employee_id := (v_ar.payload ->> 'employee_id')::UUID;
      IF v_payload_employee_id IS DISTINCT FROM v_ar.requested_by THEN
        RAISE EXCEPTION 'Regularization payload employee_id must match requested_by';
      END IF;
    END IF;

    IF NULLIF(v_ar.payload ->> 'attendance_date', '') IS NULL THEN
      RAISE EXCEPTION 'Regularization payload must include attendance_date';
    END IF;
    v_attendance_date := (v_ar.payload ->> 'attendance_date')::DATE;

    SELECT * INTO v_existing_day
    FROM public.attendance_days
    WHERE company_id = v_company_id
      AND employee_id = v_ar.requested_by
      AND attendance_date = v_attendance_date
    FOR UPDATE;

    v_status := COALESCE(NULLIF(v_ar.payload ->> 'status', ''), v_existing_day.status, 'present');
    IF v_status NOT IN ('present', 'half_day', 'absent', 'paid_leave', 'unpaid_leave', 'holiday', 'week_off') THEN
      RAISE EXCEPTION 'Invalid attendance status in regularization payload: %', v_status;
    END IF;

    v_leave_portion := COALESCE(NULLIF(v_ar.payload ->> 'leave_portion', ''), v_existing_day.leave_portion, 'none');
    IF v_leave_portion NOT IN ('none', 'full', 'first_half', 'second_half') THEN
      RAISE EXCEPTION 'Invalid leave_portion in regularization payload: %', v_leave_portion;
    END IF;

    v_leave_pay_type := CASE
      WHEN v_ar.payload ? 'leave_pay_type' THEN NULLIF(v_ar.payload ->> 'leave_pay_type', '')
      ELSE v_existing_day.leave_pay_type
    END;
    IF v_leave_pay_type IS NOT NULL AND v_leave_pay_type NOT IN ('paid', 'unpaid') THEN
      RAISE EXCEPTION 'Invalid leave_pay_type in regularization payload: %', v_leave_pay_type;
    END IF;

    v_is_late := CASE
      WHEN v_ar.payload ? 'is_late' AND jsonb_typeof(v_ar.payload -> 'is_late') = 'boolean'
        THEN (v_ar.payload ->> 'is_late')::BOOLEAN
      ELSE COALESCE(v_existing_day.is_late, false)
    END;

    v_is_field_duty := CASE
      WHEN v_ar.payload ? 'is_field_duty' AND jsonb_typeof(v_ar.payload -> 'is_field_duty') = 'boolean'
        THEN (v_ar.payload ->> 'is_field_duty')::BOOLEAN
      ELSE COALESCE(v_existing_day.is_field_duty, false)
    END;

    v_check_in_at := CASE
      WHEN v_ar.payload ? 'check_in_at' AND NULLIF(v_ar.payload ->> 'check_in_at', '') IS NOT NULL
        THEN (v_ar.payload ->> 'check_in_at')::TIMESTAMPTZ
      ELSE v_existing_day.check_in_at
    END;

    v_check_out_at := CASE
      WHEN v_ar.payload ? 'check_out_at' AND NULLIF(v_ar.payload ->> 'check_out_at', '') IS NOT NULL
        THEN (v_ar.payload ->> 'check_out_at')::TIMESTAMPTZ
      ELSE v_existing_day.check_out_at
    END;

    IF v_check_in_at IS NOT NULL AND v_check_out_at IS NOT NULL THEN
      IF v_check_out_at < v_check_in_at THEN
        RAISE EXCEPTION 'check_out_at cannot be earlier than check_in_at';
      END IF;
      v_worked_minutes := GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (v_check_out_at - v_check_in_at)) / 60))::INTEGER;
    ELSE
      v_worked_minutes := COALESCE(v_existing_day.worked_minutes, 0);
    END IF;

    v_notes := COALESCE(NULLIF(v_ar.payload ->> 'notes', ''), v_existing_day.notes);
    v_flags := COALESCE(v_existing_day.flags, '{}'::TEXT[]);
    IF NOT ('manual_override' = ANY(v_flags)) THEN
      v_flags := array_append(v_flags, 'manual_override');
    END IF;

    IF v_existing_day.id IS NOT NULL THEN
      UPDATE public.attendance_days
      SET
        status = v_status,
        computed_status = COALESCE(v_existing_day.computed_status, v_existing_day.status),
        is_late = v_is_late,
        is_field_duty = v_is_field_duty,
        leave_portion = v_leave_portion,
        leave_pay_type = v_leave_pay_type,
        check_in_at = v_check_in_at,
        check_out_at = v_check_out_at,
        worked_minutes = v_worked_minutes,
        flags = v_flags,
        is_manual_override = true,
        override_reason = v_ar.reason,
        overridden_by = v_actor_id,
        overridden_at = v_now,
        notes = v_notes
      WHERE id = v_existing_day.id
      RETURNING id INTO v_day_id;
    ELSE
      INSERT INTO public.attendance_days (
        company_id, employee_id, attendance_date, status, computed_status,
        is_late, is_field_duty, leave_portion, leave_pay_type,
        check_in_at, check_out_at, worked_minutes,
        flags, is_manual_override, override_reason, overridden_by, overridden_at, notes
      ) VALUES (
        v_company_id, v_ar.requested_by, v_attendance_date, v_status, 'absent',
        v_is_late, v_is_field_duty, v_leave_portion, v_leave_pay_type,
        v_check_in_at, v_check_out_at, v_worked_minutes,
        v_flags, true, v_ar.reason, v_actor_id, v_now, v_notes
      )
      RETURNING id INTO v_day_id;
    END IF;
  END IF;

  INSERT INTO public.audit_logs (
    company_id, actor_user_id, actor_employee_id, action, entity_type, entity_id,
    previous_values, new_values, metadata
  ) VALUES (
    v_company_id,
    (SELECT auth.uid()),
    v_actor_id,
    'regularization_' || p_decision,
    'approval_request',
    v_ar.id,
    jsonb_build_object(
      'status', v_ar.status,
      'previous_attendance_status', v_existing_day.status
    ),
    jsonb_build_object(
      'status', v_updated.status,
      'decision_note', v_updated.decision_note,
      'applied_attendance_status', v_status
    ),
    jsonb_build_object(
      'employee_id', v_ar.requested_by,
      'attendance_date', v_attendance_date,
      'attendance_day_id', v_day_id
    )
  );

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.decide_attendance_regularization(UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.decide_attendance_regularization(UUID, TEXT, TEXT) TO authenticated;

-- =============================================================================
-- 8. Private Storage Bucket: attendance-selfies (no UPDATE/DELETE for authenticated)
-- =============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'attendance-selfies', 'attendance-selfies', false, 5242880,
  ARRAY['image/jpeg', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "attendance_selfies_insert_self" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'attendance-selfies'
    AND (storage.foldername(name))[1] = private.current_company_id()::text
    AND (storage.foldername(name))[2] = private.current_employee_id()::text
    AND private.has_permission('attendance', 'punch')
  );

CREATE POLICY "attendance_selfies_select_self_or_pii" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'attendance-selfies'
    AND (storage.foldername(name))[1] = private.current_company_id()::text
    AND (
      (storage.foldername(name))[2] = private.current_employee_id()::text
      OR private.has_permission('attendance', 'view_pii')
    )
  );
