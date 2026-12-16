-- Migration 0013: Switch list_company_approver_ids to SECURITY INVOKER with explicit role grant

CREATE OR REPLACE FUNCTION public.list_company_approver_ids()
RETURNS UUID[]
LANGUAGE sql
STABLE
SECURITY INVOKER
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

REVOKE ALL ON FUNCTION public.list_company_approver_ids() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_company_approver_ids() TO authenticated;
