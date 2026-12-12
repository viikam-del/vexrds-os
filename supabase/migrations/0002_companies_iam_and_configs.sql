-- Migration 0002: Companies, IAM (Employees, Roles, Permissions, Capabilities), and System Configs

CREATE TABLE public.companies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  industry TEXT NOT NULL DEFAULT 'Industrial Printing Machinery & Consumables',
  currency TEXT NOT NULL DEFAULT 'INR',
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  working_hours JSONB NOT NULL DEFAULT '{
    "monday": {"enabled": true, "start": "09:30", "end": "18:30"},
    "tuesday": {"enabled": true, "start": "09:30", "end": "18:30"},
    "wednesday": {"enabled": true, "start": "09:30", "end": "18:30"},
    "thursday": {"enabled": true, "start": "09:30", "end": "18:30"},
    "friday": {"enabled": true, "start": "09:30", "end": "18:30"},
    "saturday": {"enabled": true, "start": "09:30", "end": "14:30"},
    "sunday": {"enabled": false, "start": null, "end": null}
  }'::jsonb,
  contact_email TEXT,
  contact_phone TEXT,
  address JSONB NOT NULL DEFAULT '{}'::jsonb,
  logo_storage_path TEXT,
  settings JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TRIGGER trg_companies_updated_at
  BEFORE UPDATE ON public.companies
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

CREATE TABLE public.employees (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  auth_user_id UUID UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL,
  employee_code TEXT NOT NULL,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT,
  designation TEXT NOT NULL DEFAULT 'Team Member',
  reporting_manager_id UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  avatar_storage_path TEXT,
  status TEXT NOT NULL DEFAULT 'invited' CHECK (status IN ('invited', 'active', 'inactive')),
  is_field_eligible BOOLEAN NOT NULL DEFAULT false,
  working_hours_override JSONB,
  notification_preferences JSONB NOT NULL DEFAULT '{"in_app": true, "reminders": true}'::jsonb,
  created_by UUID,
  updated_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  deleted_at TIMESTAMPTZ,
  CONSTRAINT uq_employees_company_code UNIQUE (company_id, employee_code),
  CONSTRAINT uq_employees_company_email UNIQUE (company_id, email)
);

CREATE INDEX idx_employees_company_status ON public.employees(company_id, status) WHERE deleted_at IS NULL;
CREATE INDEX idx_employees_auth_user_id ON public.employees(auth_user_id) WHERE auth_user_id IS NOT NULL AND deleted_at IS NULL;
CREATE INDEX idx_employees_manager ON public.employees(reporting_manager_id) WHERE reporting_manager_id IS NOT NULL;

CREATE TRIGGER trg_employees_updated_at
  BEFORE UPDATE ON public.employees
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

CREATE TABLE public.capabilities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'general',
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_capabilities_company_code UNIQUE (company_id, code)
);

CREATE INDEX idx_capabilities_company ON public.capabilities(company_id);

CREATE TABLE public.employee_capabilities (
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  capability_id UUID NOT NULL REFERENCES public.capabilities(id) ON DELETE CASCADE,
  proficiency_level SMALLINT NOT NULL DEFAULT 3 CHECK (proficiency_level BETWEEN 1 AND 5),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  PRIMARY KEY (employee_id, capability_id)
);

CREATE INDEX idx_employee_capabilities_cap ON public.employee_capabilities(capability_id);

CREATE TABLE public.roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  is_system BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_roles_company_code UNIQUE (company_id, code)
);

CREATE INDEX idx_roles_company ON public.roles(company_id);

CREATE TRIGGER trg_roles_updated_at
  BEFORE UPDATE ON public.roles
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

CREATE TABLE public.permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  module TEXT NOT NULL,
  action TEXT NOT NULL,
  description TEXT,
  CONSTRAINT uq_permissions_module_action UNIQUE (module, action)
);

CREATE TABLE public.role_permissions (
  role_id UUID NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
  permission_id UUID NOT NULL REFERENCES public.permissions(id) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_id)
);

CREATE INDEX idx_role_permissions_perm ON public.role_permissions(permission_id);

CREATE TABLE public.employee_roles (
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  role_id UUID NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  PRIMARY KEY (employee_id, role_id)
);

CREATE INDEX idx_employee_roles_role ON public.employee_roles(role_id);

CREATE TABLE public.employee_permission_overrides (
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  permission_id UUID NOT NULL REFERENCES public.permissions(id) ON DELETE CASCADE,
  effect TEXT NOT NULL CHECK (effect IN ('allow', 'deny')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  PRIMARY KEY (employee_id, permission_id)
);

CREATE TABLE public.employee_unavailability (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('leave', 'training', 'blocked')),
  start_at TIMESTAMPTZ NOT NULL,
  end_at TIMESTAMPTZ NOT NULL,
  reason TEXT,
  approved_by UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT chk_unavailability_window CHECK (end_at > start_at)
);

CREATE INDEX idx_unavailability_lookup ON public.employee_unavailability(company_id, employee_id, start_at, end_at);

CREATE TABLE public.system_configs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  config_type TEXT NOT NULL,
  code TEXT NOT NULL,
  label TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT 'slate',
  sort_order INT NOT NULL DEFAULT 0,
  is_default BOOLEAN NOT NULL DEFAULT false,
  is_active BOOLEAN NOT NULL DEFAULT true,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_system_configs_company_type_code UNIQUE (company_id, config_type, code)
);

CREATE INDEX idx_system_configs_lookup ON public.system_configs(company_id, config_type, sort_order) WHERE is_active = true;

CREATE TRIGGER trg_system_configs_updated_at
  BEFORE UPDATE ON public.system_configs
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
