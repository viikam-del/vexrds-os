-- Migration 0017: Advisor hardening (FK index, split FOR ALL RLS policies, lock down public SECURITY DEFINER RPCs)

-- =============================================================================
-- 1. Covering FK index for sales_quotes(opportunity_id)
-- =============================================================================
CREATE INDEX IF NOT EXISTS idx_sales_quotes_opportunity_fk
  ON public.sales_quotes(opportunity_id);

-- =============================================================================
-- 2. Split overlapping FOR ALL policies into INSERT / UPDATE / DELETE
--    so authenticated SELECT queries only evaluate one permissive SELECT policy.
-- =============================================================================

-- capabilities
DROP POLICY IF EXISTS capabilities_manage_admin ON public.capabilities;
CREATE POLICY capabilities_insert_admin ON public.capabilities
  FOR INSERT TO authenticated
  WITH CHECK (company_id = private.current_company_id() AND private.has_permission('admin', 'edit'));
CREATE POLICY capabilities_update_admin ON public.capabilities
  FOR UPDATE TO authenticated
  USING (company_id = private.current_company_id() AND private.has_permission('admin', 'edit'))
  WITH CHECK (company_id = private.current_company_id() AND private.has_permission('admin', 'edit'));
CREATE POLICY capabilities_delete_admin ON public.capabilities
  FOR DELETE TO authenticated
  USING (company_id = private.current_company_id() AND private.has_permission('admin', 'edit'));

-- employee_capabilities
DROP POLICY IF EXISTS employee_capabilities_manage_admin ON public.employee_capabilities;
CREATE POLICY employee_capabilities_insert_admin ON public.employee_capabilities
  FOR INSERT TO authenticated
  WITH CHECK (
    private.has_permission('admin', 'edit')
    AND EXISTS (SELECT 1 FROM public.employees e WHERE e.id = employee_id AND e.company_id = private.current_company_id())
  );
CREATE POLICY employee_capabilities_update_admin ON public.employee_capabilities
  FOR UPDATE TO authenticated
  USING (
    private.has_permission('admin', 'edit')
    AND EXISTS (SELECT 1 FROM public.employees e WHERE e.id = employee_id AND e.company_id = private.current_company_id())
  )
  WITH CHECK (
    private.has_permission('admin', 'edit')
    AND EXISTS (SELECT 1 FROM public.employees e WHERE e.id = employee_id AND e.company_id = private.current_company_id())
  );
CREATE POLICY employee_capabilities_delete_admin ON public.employee_capabilities
  FOR DELETE TO authenticated
  USING (
    private.has_permission('admin', 'edit')
    AND EXISTS (SELECT 1 FROM public.employees e WHERE e.id = employee_id AND e.company_id = private.current_company_id())
  );

-- employee_permission_overrides
DROP POLICY IF EXISTS employee_overrides_manage_admin ON public.employee_permission_overrides;
CREATE POLICY employee_overrides_insert_admin ON public.employee_permission_overrides
  FOR INSERT TO authenticated
  WITH CHECK (
    private.has_permission('admin', 'edit')
    AND EXISTS (SELECT 1 FROM public.employees e WHERE e.id = employee_id AND e.company_id = private.current_company_id())
  );
CREATE POLICY employee_overrides_update_admin ON public.employee_permission_overrides
  FOR UPDATE TO authenticated
  USING (
    private.has_permission('admin', 'edit')
    AND EXISTS (SELECT 1 FROM public.employees e WHERE e.id = employee_id AND e.company_id = private.current_company_id())
  )
  WITH CHECK (
    private.has_permission('admin', 'edit')
    AND EXISTS (SELECT 1 FROM public.employees e WHERE e.id = employee_id AND e.company_id = private.current_company_id())
  );
CREATE POLICY employee_overrides_delete_admin ON public.employee_permission_overrides
  FOR DELETE TO authenticated
  USING (
    private.has_permission('admin', 'edit')
    AND EXISTS (SELECT 1 FROM public.employees e WHERE e.id = employee_id AND e.company_id = private.current_company_id())
  );

-- employee_roles
DROP POLICY IF EXISTS employee_roles_manage_admin ON public.employee_roles;
CREATE POLICY employee_roles_insert_admin ON public.employee_roles
  FOR INSERT TO authenticated
  WITH CHECK (
    private.has_permission('admin', 'edit')
    AND EXISTS (SELECT 1 FROM public.employees e WHERE e.id = employee_id AND e.company_id = private.current_company_id())
  );
CREATE POLICY employee_roles_update_admin ON public.employee_roles
  FOR UPDATE TO authenticated
  USING (
    private.has_permission('admin', 'edit')
    AND EXISTS (SELECT 1 FROM public.employees e WHERE e.id = employee_id AND e.company_id = private.current_company_id())
  )
  WITH CHECK (
    private.has_permission('admin', 'edit')
    AND EXISTS (SELECT 1 FROM public.employees e WHERE e.id = employee_id AND e.company_id = private.current_company_id())
  );
CREATE POLICY employee_roles_delete_admin ON public.employee_roles
  FOR DELETE TO authenticated
  USING (
    private.has_permission('admin', 'edit')
    AND EXISTS (SELECT 1 FROM public.employees e WHERE e.id = employee_id AND e.company_id = private.current_company_id())
  );

-- employee_unavailability
DROP POLICY IF EXISTS unavailability_manage_admin_or_self ON public.employee_unavailability;
CREATE POLICY unavailability_insert_admin_or_self ON public.employee_unavailability
  FOR INSERT TO authenticated
  WITH CHECK (
    company_id = private.current_company_id()
    AND (private.has_permission('admin', 'edit') OR employee_id = private.current_employee_id())
  );
CREATE POLICY unavailability_update_admin_or_self ON public.employee_unavailability
  FOR UPDATE TO authenticated
  USING (
    company_id = private.current_company_id()
    AND (private.has_permission('admin', 'edit') OR employee_id = private.current_employee_id())
  )
  WITH CHECK (
    company_id = private.current_company_id()
    AND (private.has_permission('admin', 'edit') OR employee_id = private.current_employee_id())
  );
CREATE POLICY unavailability_delete_admin_or_self ON public.employee_unavailability
  FOR DELETE TO authenticated
  USING (
    company_id = private.current_company_id()
    AND (private.has_permission('admin', 'edit') OR employee_id = private.current_employee_id())
  );

-- role_permissions
DROP POLICY IF EXISTS role_permissions_manage_admin ON public.role_permissions;
CREATE POLICY role_permissions_insert_admin ON public.role_permissions
  FOR INSERT TO authenticated
  WITH CHECK (
    private.has_permission('admin', 'edit')
    AND EXISTS (SELECT 1 FROM public.roles r WHERE r.id = role_id AND r.company_id = private.current_company_id())
  );
CREATE POLICY role_permissions_update_admin ON public.role_permissions
  FOR UPDATE TO authenticated
  USING (
    private.has_permission('admin', 'edit')
    AND EXISTS (SELECT 1 FROM public.roles r WHERE r.id = role_id AND r.company_id = private.current_company_id())
  )
  WITH CHECK (
    private.has_permission('admin', 'edit')
    AND EXISTS (SELECT 1 FROM public.roles r WHERE r.id = role_id AND r.company_id = private.current_company_id())
  );
CREATE POLICY role_permissions_delete_admin ON public.role_permissions
  FOR DELETE TO authenticated
  USING (
    private.has_permission('admin', 'edit')
    AND EXISTS (SELECT 1 FROM public.roles r WHERE r.id = role_id AND r.company_id = private.current_company_id())
  );

-- roles
DROP POLICY IF EXISTS roles_manage_admin ON public.roles;
CREATE POLICY roles_insert_admin ON public.roles
  FOR INSERT TO authenticated
  WITH CHECK (company_id = private.current_company_id() AND private.has_permission('admin', 'edit'));
CREATE POLICY roles_update_admin ON public.roles
  FOR UPDATE TO authenticated
  USING (company_id = private.current_company_id() AND private.has_permission('admin', 'edit'))
  WITH CHECK (company_id = private.current_company_id() AND private.has_permission('admin', 'edit'));
CREATE POLICY roles_delete_admin ON public.roles
  FOR DELETE TO authenticated
  USING (company_id = private.current_company_id() AND private.has_permission('admin', 'edit'));

-- system_configs
DROP POLICY IF EXISTS system_configs_manage_admin ON public.system_configs;
CREATE POLICY system_configs_insert_admin ON public.system_configs
  FOR INSERT TO authenticated
  WITH CHECK (company_id = private.current_company_id() AND private.has_permission('admin', 'edit'));
CREATE POLICY system_configs_update_admin ON public.system_configs
  FOR UPDATE TO authenticated
  USING (company_id = private.current_company_id() AND private.has_permission('admin', 'edit'))
  WITH CHECK (company_id = private.current_company_id() AND private.has_permission('admin', 'edit'));
CREATE POLICY system_configs_delete_admin ON public.system_configs
  FOR DELETE TO authenticated
  USING (company_id = private.current_company_id() AND private.has_permission('admin', 'edit'));

-- =============================================================================
-- 3. Restrict token-gated SECURITY DEFINER RPCs to service_role only
--    (Next.js server route/page calls them with SUPABASE_SECRET_KEY)
-- =============================================================================
REVOKE ALL ON FUNCTION public.get_shared_service_report(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_shared_service_report(TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.submit_shared_service_feedback(TEXT, TEXT, INTEGER, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_shared_service_feedback(TEXT, TEXT, INTEGER, TEXT) TO service_role;
