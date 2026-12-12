-- Migration 0004: Row-Level Security (PostgreSQL 17 best practices) and Storage Buckets

-- =============================================================================
-- Private Security Helpers (SECURITY DEFINER in non-exposed `private` schema)
-- =============================================================================

CREATE OR REPLACE FUNCTION private.current_employee_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT e.id
  FROM public.employees e
  WHERE e.auth_user_id = (select auth.uid())
    AND e.status = 'active'
    AND e.deleted_at IS NULL
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION private.current_company_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT e.company_id
  FROM public.employees e
  WHERE e.auth_user_id = (select auth.uid())
    AND e.status = 'active'
    AND e.deleted_at IS NULL
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION private.has_permission(p_module TEXT, p_action TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_employee_id UUID;
  v_override TEXT;
  v_has_role_perm BOOLEAN;
BEGIN
  v_employee_id := private.current_employee_id();
  IF v_employee_id IS NULL THEN
    RETURN false;
  END IF;

  -- Explicit per-employee override takes precedence (deny overrides allow)
  SELECT epo.effect INTO v_override
  FROM public.employee_permission_overrides epo
  JOIN public.permissions p ON p.id = epo.permission_id
  WHERE epo.employee_id = v_employee_id
    AND p.module = p_module
    AND p.action = p_action
  LIMIT 1;

  IF v_override = 'deny' THEN
    RETURN false;
  ELSIF v_override = 'allow' THEN
    RETURN true;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.employee_roles er
    JOIN public.role_permissions rp ON rp.role_id = er.role_id
    JOIN public.permissions p ON p.id = rp.permission_id
    WHERE er.employee_id = v_employee_id
      AND p.module = p_module
      AND p.action = p_action
  ) INTO v_has_role_perm;

  RETURN COALESCE(v_has_role_perm, false);
END;
$$;

REVOKE ALL ON FUNCTION private.current_employee_id() FROM PUBLIC;
REVOKE ALL ON FUNCTION private.current_company_id() FROM PUBLIC;
REVOKE ALL ON FUNCTION private.has_permission(TEXT, TEXT) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION private.current_employee_id() TO authenticated;
GRANT EXECUTE ON FUNCTION private.current_company_id() TO authenticated;
GRANT EXECUTE ON FUNCTION private.has_permission(TEXT, TEXT) TO authenticated;

-- =============================================================================
-- Enable RLS on all public tables
-- =============================================================================

ALTER TABLE public.companies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.capabilities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_capabilities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_permission_overrides ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_unavailability ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.system_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.record_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.approval_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- =============================================================================
-- RLS Policies (always TO authenticated, paired SELECT+UPDATE USING/WITH CHECK)
-- =============================================================================

-- companies
CREATE POLICY "companies_select_member" ON public.companies
  FOR SELECT TO authenticated
  USING (id = private.current_company_id());

CREATE POLICY "companies_update_admin" ON public.companies
  FOR UPDATE TO authenticated
  USING (id = private.current_company_id() AND private.has_permission('admin', 'edit'))
  WITH CHECK (id = private.current_company_id() AND private.has_permission('admin', 'edit'));

-- employees
CREATE POLICY "employees_select_company" ON public.employees
  FOR SELECT TO authenticated
  USING (company_id = private.current_company_id() AND deleted_at IS NULL);

CREATE POLICY "employees_insert_admin" ON public.employees
  FOR INSERT TO authenticated
  WITH CHECK (company_id = private.current_company_id() AND private.has_permission('admin', 'create'));

CREATE POLICY "employees_update_admin_or_self_prefs" ON public.employees
  FOR UPDATE TO authenticated
  USING (
    company_id = private.current_company_id()
    AND (private.has_permission('admin', 'edit') OR id = private.current_employee_id())
  )
  WITH CHECK (
    company_id = private.current_company_id()
    AND (private.has_permission('admin', 'edit') OR id = private.current_employee_id())
  );

-- capabilities & employee_capabilities
CREATE POLICY "capabilities_select_company" ON public.capabilities
  FOR SELECT TO authenticated
  USING (company_id = private.current_company_id());

CREATE POLICY "capabilities_manage_admin" ON public.capabilities
  FOR ALL TO authenticated
  USING (company_id = private.current_company_id() AND private.has_permission('admin', 'edit'))
  WITH CHECK (company_id = private.current_company_id() AND private.has_permission('admin', 'edit'));

CREATE POLICY "employee_capabilities_select_company" ON public.employee_capabilities
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.employees e
    WHERE e.id = employee_id AND e.company_id = private.current_company_id()
  ));

CREATE POLICY "employee_capabilities_manage_admin" ON public.employee_capabilities
  FOR ALL TO authenticated
  USING (
    private.has_permission('admin', 'edit')
    AND EXISTS (SELECT 1 FROM public.employees e WHERE e.id = employee_id AND e.company_id = private.current_company_id())
  )
  WITH CHECK (
    private.has_permission('admin', 'edit')
    AND EXISTS (SELECT 1 FROM public.employees e WHERE e.id = employee_id AND e.company_id = private.current_company_id())
  );

-- roles, permissions, role_permissions, employee_roles, overrides
CREATE POLICY "roles_select_company" ON public.roles
  FOR SELECT TO authenticated
  USING (company_id = private.current_company_id());

CREATE POLICY "roles_manage_admin" ON public.roles
  FOR ALL TO authenticated
  USING (company_id = private.current_company_id() AND private.has_permission('admin', 'edit'))
  WITH CHECK (company_id = private.current_company_id() AND private.has_permission('admin', 'edit'));

CREATE POLICY "permissions_select_authenticated" ON public.permissions
  FOR SELECT TO authenticated
  USING (private.current_employee_id() IS NOT NULL);

CREATE POLICY "role_permissions_select_company" ON public.role_permissions
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.roles r WHERE r.id = role_id AND r.company_id = private.current_company_id()
  ));

CREATE POLICY "role_permissions_manage_admin" ON public.role_permissions
  FOR ALL TO authenticated
  USING (
    private.has_permission('admin', 'edit')
    AND EXISTS (SELECT 1 FROM public.roles r WHERE r.id = role_id AND r.company_id = private.current_company_id())
  )
  WITH CHECK (
    private.has_permission('admin', 'edit')
    AND EXISTS (SELECT 1 FROM public.roles r WHERE r.id = role_id AND r.company_id = private.current_company_id())
  );

CREATE POLICY "employee_roles_select_company" ON public.employee_roles
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.employees e WHERE e.id = employee_id AND e.company_id = private.current_company_id()
  ));

CREATE POLICY "employee_roles_manage_admin" ON public.employee_roles
  FOR ALL TO authenticated
  USING (
    private.has_permission('admin', 'edit')
    AND EXISTS (SELECT 1 FROM public.employees e WHERE e.id = employee_id AND e.company_id = private.current_company_id())
  )
  WITH CHECK (
    private.has_permission('admin', 'edit')
    AND EXISTS (SELECT 1 FROM public.employees e WHERE e.id = employee_id AND e.company_id = private.current_company_id())
  );

CREATE POLICY "employee_overrides_select_company" ON public.employee_permission_overrides
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.employees e WHERE e.id = employee_id AND e.company_id = private.current_company_id()
  ));

CREATE POLICY "employee_overrides_manage_admin" ON public.employee_permission_overrides
  FOR ALL TO authenticated
  USING (
    private.has_permission('admin', 'edit')
    AND EXISTS (SELECT 1 FROM public.employees e WHERE e.id = employee_id AND e.company_id = private.current_company_id())
  )
  WITH CHECK (
    private.has_permission('admin', 'edit')
    AND EXISTS (SELECT 1 FROM public.employees e WHERE e.id = employee_id AND e.company_id = private.current_company_id())
  );

-- employee_unavailability
CREATE POLICY "unavailability_select_company" ON public.employee_unavailability
  FOR SELECT TO authenticated
  USING (company_id = private.current_company_id());

CREATE POLICY "unavailability_manage_admin_or_self" ON public.employee_unavailability
  FOR ALL TO authenticated
  USING (
    company_id = private.current_company_id()
    AND (private.has_permission('admin', 'edit') OR employee_id = private.current_employee_id())
  )
  WITH CHECK (
    company_id = private.current_company_id()
    AND (private.has_permission('admin', 'edit') OR employee_id = private.current_employee_id())
  );

-- system_configs
CREATE POLICY "system_configs_select_company" ON public.system_configs
  FOR SELECT TO authenticated
  USING (company_id = private.current_company_id());

CREATE POLICY "system_configs_manage_admin" ON public.system_configs
  FOR ALL TO authenticated
  USING (company_id = private.current_company_id() AND private.has_permission('admin', 'edit'))
  WITH CHECK (company_id = private.current_company_id() AND private.has_permission('admin', 'edit'));

-- customers, customer_contacts, customer_locations
CREATE POLICY "customers_select_permitted" ON public.customers
  FOR SELECT TO authenticated
  USING (
    company_id = private.current_company_id()
    AND deleted_at IS NULL
    AND private.has_permission('customers', 'view')
  );

CREATE POLICY "customers_insert_permitted" ON public.customers
  FOR INSERT TO authenticated
  WITH CHECK (
    company_id = private.current_company_id()
    AND private.has_permission('customers', 'create')
  );

CREATE POLICY "customers_update_permitted" ON public.customers
  FOR UPDATE TO authenticated
  USING (
    company_id = private.current_company_id()
    AND private.has_permission('customers', 'edit')
  )
  WITH CHECK (
    company_id = private.current_company_id()
    AND private.has_permission('customers', 'edit')
  );

CREATE POLICY "customer_contacts_select_permitted" ON public.customer_contacts
  FOR SELECT TO authenticated
  USING (
    company_id = private.current_company_id()
    AND deleted_at IS NULL
    AND private.has_permission('customers', 'view')
  );

CREATE POLICY "customer_contacts_insert_permitted" ON public.customer_contacts
  FOR INSERT TO authenticated
  WITH CHECK (
    company_id = private.current_company_id()
    AND private.has_permission('customers', 'create')
  );

CREATE POLICY "customer_contacts_update_permitted" ON public.customer_contacts
  FOR UPDATE TO authenticated
  USING (
    company_id = private.current_company_id()
    AND private.has_permission('customers', 'edit')
  )
  WITH CHECK (
    company_id = private.current_company_id()
    AND private.has_permission('customers', 'edit')
  );

CREATE POLICY "customer_locations_select_permitted" ON public.customer_locations
  FOR SELECT TO authenticated
  USING (
    company_id = private.current_company_id()
    AND deleted_at IS NULL
    AND private.has_permission('customers', 'view')
  );

CREATE POLICY "customer_locations_insert_permitted" ON public.customer_locations
  FOR INSERT TO authenticated
  WITH CHECK (
    company_id = private.current_company_id()
    AND private.has_permission('customers', 'create')
  );

CREATE POLICY "customer_locations_update_permitted" ON public.customer_locations
  FOR UPDATE TO authenticated
  USING (
    company_id = private.current_company_id()
    AND private.has_permission('customers', 'edit')
  )
  WITH CHECK (
    company_id = private.current_company_id()
    AND private.has_permission('customers', 'edit')
  );

-- attachments
CREATE POLICY "attachments_select_company" ON public.attachments
  FOR SELECT TO authenticated
  USING (company_id = private.current_company_id() AND deleted_at IS NULL);

CREATE POLICY "attachments_insert_company" ON public.attachments
  FOR INSERT TO authenticated
  WITH CHECK (company_id = private.current_company_id() AND private.current_employee_id() IS NOT NULL);

CREATE POLICY "attachments_update_uploader_or_admin" ON public.attachments
  FOR UPDATE TO authenticated
  USING (
    company_id = private.current_company_id()
    AND (uploaded_by = private.current_employee_id() OR private.has_permission('admin', 'delete'))
  )
  WITH CHECK (
    company_id = private.current_company_id()
    AND (uploaded_by = private.current_employee_id() OR private.has_permission('admin', 'delete'))
  );

-- record_comments
CREATE POLICY "record_comments_select_company" ON public.record_comments
  FOR SELECT TO authenticated
  USING (company_id = private.current_company_id() AND deleted_at IS NULL);

CREATE POLICY "record_comments_insert_company" ON public.record_comments
  FOR INSERT TO authenticated
  WITH CHECK (
    company_id = private.current_company_id()
    AND author_id = private.current_employee_id()
  );

CREATE POLICY "record_comments_update_author" ON public.record_comments
  FOR UPDATE TO authenticated
  USING (company_id = private.current_company_id() AND author_id = private.current_employee_id())
  WITH CHECK (company_id = private.current_company_id() AND author_id = private.current_employee_id());

-- notifications
CREATE POLICY "notifications_select_recipient" ON public.notifications
  FOR SELECT TO authenticated
  USING (
    company_id = private.current_company_id()
    AND recipient_employee_id = private.current_employee_id()
  );

CREATE POLICY "notifications_insert_company" ON public.notifications
  FOR INSERT TO authenticated
  WITH CHECK (company_id = private.current_company_id() AND private.current_employee_id() IS NOT NULL);

CREATE POLICY "notifications_update_recipient" ON public.notifications
  FOR UPDATE TO authenticated
  USING (
    company_id = private.current_company_id()
    AND recipient_employee_id = private.current_employee_id()
  )
  WITH CHECK (
    company_id = private.current_company_id()
    AND recipient_employee_id = private.current_employee_id()
  );

-- activity_logs (append-only)
CREATE POLICY "activity_logs_select_company" ON public.activity_logs
  FOR SELECT TO authenticated
  USING (company_id = private.current_company_id());

CREATE POLICY "activity_logs_insert_company" ON public.activity_logs
  FOR INSERT TO authenticated
  WITH CHECK (company_id = private.current_company_id() AND private.current_employee_id() IS NOT NULL);

-- approval_requests
CREATE POLICY "approval_requests_select_company" ON public.approval_requests
  FOR SELECT TO authenticated
  USING (company_id = private.current_company_id());

CREATE POLICY "approval_requests_insert_company" ON public.approval_requests
  FOR INSERT TO authenticated
  WITH CHECK (
    company_id = private.current_company_id()
    AND requested_by = private.current_employee_id()
  );

CREATE POLICY "approval_requests_update_approver" ON public.approval_requests
  FOR UPDATE TO authenticated
  USING (
    company_id = private.current_company_id()
    AND (private.has_permission('admin', 'approve') OR requested_by = private.current_employee_id())
  )
  WITH CHECK (
    company_id = private.current_company_id()
    AND (private.has_permission('admin', 'approve') OR requested_by = private.current_employee_id())
  );

-- audit_logs (strictly append-only; readable only with admin.view or admin.audit_view)
CREATE POLICY "audit_logs_select_admin" ON public.audit_logs
  FOR SELECT TO authenticated
  USING (
    company_id = private.current_company_id()
    AND (private.has_permission('admin', 'view') OR private.has_permission('admin', 'audit_view'))
  );

CREATE POLICY "audit_logs_insert_authenticated" ON public.audit_logs
  FOR INSERT TO authenticated
  WITH CHECK (company_id = private.current_company_id() AND private.current_employee_id() IS NOT NULL);

-- =============================================================================
-- Private Storage Buckets & Storage RLS
-- =============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('company-attachments', 'company-attachments', false, 26214400, ARRAY[
    'image/jpeg', 'image/png', 'image/webp', 'application/pdf',
    'text/plain', 'text/csv',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ]),
  ('knowledge-base', 'knowledge-base', false, 52428800, ARRAY[
    'image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'video/mp4'
  ]),
  ('avatars', 'avatars', false, 5242880, ARRAY[
    'image/jpeg', 'image/png', 'image/webp'
  ])
ON CONFLICT (id) DO NOTHING;

-- Storage objects scoped by first folder segment = company_id
CREATE POLICY "storage_company_read" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id IN ('company-attachments', 'knowledge-base', 'avatars')
    AND (storage.foldername(name))[1] = private.current_company_id()::text
  );

CREATE POLICY "storage_company_insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id IN ('company-attachments', 'knowledge-base', 'avatars')
    AND (storage.foldername(name))[1] = private.current_company_id()::text
  );

CREATE POLICY "storage_company_update" ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id IN ('company-attachments', 'knowledge-base', 'avatars')
    AND (storage.foldername(name))[1] = private.current_company_id()::text
  )
  WITH CHECK (
    bucket_id IN ('company-attachments', 'knowledge-base', 'avatars')
    AND (storage.foldername(name))[1] = private.current_company_id()::text
  );
