-- Migration 0005: Seed Global Permissions Catalog and Bootstrap Helper

INSERT INTO public.permissions (module, action, description) VALUES
  -- Customers
  ('customers', 'view', 'View central customer directory and Customer 360'),
  ('customers', 'create', 'Create new customer records, contacts, and locations'),
  ('customers', 'edit', 'Edit customer details, contacts, and locations'),
  ('customers', 'assign', 'Assign relationship managers to customers'),
  ('customers', 'export', 'Export customer records'),
  ('customers', 'delete', 'Archive/soft-delete customer records'),
  -- Sales CRM
  ('crm', 'view', 'View leads, opportunities, and CRM dashboard'),
  ('crm', 'create', 'Create leads, opportunities, interactions, and follow-ups'),
  ('crm', 'edit', 'Update leads, pipeline stages, and follow-ups'),
  ('crm', 'assign', 'Assign lead and opportunity owners'),
  ('crm', 'approve', 'Approve pipeline overrides or deal closures'),
  ('crm', 'export', 'Export CRM data'),
  ('crm', 'delete', 'Archive leads or opportunities'),
  -- Service & Engineering
  ('service', 'view', 'View service tickets, visits, and service dashboard'),
  ('service', 'create', 'Create service tickets and log visits'),
  ('service', 'edit', 'Update service tickets, visits, diagnoses, and reports'),
  ('service', 'assign', 'Dispatch and allocate engineers to tickets and visits'),
  ('service', 'approve', 'Approve service reports and escalations'),
  ('service', 'export', 'Export service reports and service logs'),
  ('service', 'delete', 'Archive service tickets'),
  -- Calendar
  ('calendar', 'view', 'View personal, team, and company calendars'),
  ('calendar', 'create', 'Schedule meetings, visits, and events'),
  ('calendar', 'edit', 'Reschedule or modify events'),
  ('calendar', 'assign', 'Invite or assign employees to calendar events'),
  ('calendar', 'override_conflict', 'Override scheduling conflicts with a logged reason'),
  ('calendar', 'delete', 'Cancel/archive calendar events'),
  -- Tasks
  ('tasks', 'view', 'View assigned and relevant tasks'),
  ('tasks', 'create', 'Create tasks across modules'),
  ('tasks', 'edit', 'Edit and complete tasks'),
  ('tasks', 'assign', 'Assign tasks to team members'),
  ('tasks', 'delete', 'Archive tasks'),
  -- Catalog, Machines & KB
  ('catalog', 'view', 'View product catalog, machine registry, and knowledge base'),
  ('catalog', 'create', 'Add products, machine instances, and KB articles'),
  ('catalog', 'edit', 'Edit products, machine warranty/status, and KB articles'),
  ('catalog', 'approve', 'Publish or approve official KB documentation'),
  ('catalog', 'export', 'Export catalog or machine lists'),
  ('catalog', 'delete', 'Archive catalog or machine entries'),
  -- Analytics
  ('analytics', 'view', 'View management and operational analytics'),
  ('analytics', 'export', 'Export operational reports'),
  -- Administration
  ('admin', 'view', 'View company settings, employee directory, and roles'),
  ('admin', 'create', 'Invite employees and create roles/configs'),
  ('admin', 'edit', 'Modify company settings, employees, roles, and configs'),
  ('admin', 'approve', 'Approve pending workflow requests'),
  ('admin', 'audit_view', 'View immutable system audit logs'),
  ('admin', 'delete', 'Deactivate employees or remove configurable lookups')
ON CONFLICT (module, action) DO NOTHING;

-- Bootstrap function to seed a new company with default roles, capabilities, and configs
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

  -- Admin gets all permissions
  INSERT INTO public.role_permissions (role_id, permission_id)
  SELECT v_role_admin, p.id FROM public.permissions p
  ON CONFLICT DO NOTHING;

  -- Head Engineer
  INSERT INTO public.role_permissions (role_id, permission_id)
  SELECT v_role_head_eng, p.id FROM public.permissions p
  WHERE (p.module = 'customers' AND p.action IN ('view', 'create', 'edit'))
     OR (p.module = 'crm' AND p.action IN ('view'))
     OR (p.module = 'service' AND p.action IN ('view', 'create', 'edit', 'assign', 'approve', 'export'))
     OR (p.module = 'calendar' AND p.action IN ('view', 'create', 'edit', 'assign', 'override_conflict'))
     OR (p.module = 'tasks' AND p.action IN ('view', 'create', 'edit', 'assign'))
     OR (p.module = 'catalog' AND p.action IN ('view', 'create', 'edit', 'approve', 'export'))
     OR (p.module = 'analytics' AND p.action IN ('view', 'export'))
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
