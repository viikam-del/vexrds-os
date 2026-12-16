-- Migration 0014: Harden self-update / self-approval triggers and add atomic stock decrement RPC

-- =============================================================================
-- 1. Prevent non-approvers from self-approving approval_requests via direct SQL/PostgREST
-- =============================================================================
CREATE OR REPLACE FUNCTION private.guard_approval_request_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private
AS $$
BEGIN
  IF (SELECT auth.uid()) IS NOT NULL
     AND NOT private.has_permission('admin', 'approve') THEN
    IF OLD.requested_by IS DISTINCT FROM private.current_employee_id() THEN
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

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_approval_request_update ON public.approval_requests;
CREATE TRIGGER trg_guard_approval_request_update
  BEFORE UPDATE ON public.approval_requests
  FOR EACH ROW
  EXECUTE FUNCTION private.guard_approval_request_update();

-- =============================================================================
-- 2. Prevent non-admin employees from escalating designation, manager, or status on self-update
-- =============================================================================
CREATE OR REPLACE FUNCTION private.guard_employee_self_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private
AS $$
BEGIN
  IF (SELECT auth.uid()) IS NOT NULL
     AND NOT private.has_permission('admin', 'edit') THEN
    IF OLD.id IS DISTINCT FROM private.current_employee_id() THEN
      RAISE EXCEPTION 'Only administrators can edit other employee records';
    END IF;
    IF NEW.company_id IS DISTINCT FROM OLD.company_id
       OR NEW.auth_user_id IS DISTINCT FROM OLD.auth_user_id
       OR NEW.employee_code IS DISTINCT FROM OLD.employee_code
       OR NEW.email IS DISTINCT FROM OLD.email
       OR NEW.designation IS DISTINCT FROM OLD.designation
       OR NEW.reporting_manager_id IS DISTINCT FROM OLD.reporting_manager_id
       OR NEW.is_field_eligible IS DISTINCT FROM OLD.is_field_eligible
       OR NEW.status IS DISTINCT FROM OLD.status
       OR NEW.deleted_at IS DISTINCT FROM OLD.deleted_at THEN
      RAISE EXCEPTION 'You do not have permission to modify protected employee profile fields';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_employee_self_update ON public.employees;
CREATE TRIGGER trg_guard_employee_self_update
  BEFORE UPDATE ON public.employees
  FOR EACH ROW
  EXECUTE FUNCTION private.guard_employee_self_update();

-- =============================================================================
-- 3. Atomic inventory decrement RPC for visit_parts_used
-- =============================================================================
CREATE OR REPLACE FUNCTION public.decrement_product_stock(
  p_product_id UUID,
  p_quantity NUMERIC
)
RETURNS TABLE (
  id UUID,
  sku TEXT,
  name TEXT,
  stock_qty NUMERIC,
  reorder_level NUMERIC,
  unit_of_measure TEXT,
  previous_stock NUMERIC
)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, private
AS $$
DECLARE
  v_company_id UUID;
  v_emp_id UUID;
BEGIN
  v_company_id := private.current_company_id();
  v_emp_id := private.current_employee_id();

  IF v_company_id IS NULL OR v_emp_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT (private.has_permission('service', 'edit') OR private.has_permission('catalog', 'edit')) THEN
    RAISE EXCEPTION 'Permission denied to adjust inventory stock';
  END IF;

  IF p_quantity IS NULL OR p_quantity <= 0 THEN
    RAISE EXCEPTION 'Quantity must be positive';
  END IF;

  RETURN QUERY
  WITH prev AS (
    SELECT p.id, p.stock_qty AS old_qty
    FROM public.products p
    WHERE p.id = p_product_id
      AND p.company_id = v_company_id
      AND p.deleted_at IS NULL
    FOR UPDATE
  ),
  upd AS (
    UPDATE public.products p
    SET
      stock_qty = GREATEST(0, COALESCE(p.stock_qty, 0) - p_quantity),
      updated_by = v_emp_id
    FROM prev
    WHERE p.id = prev.id
    RETURNING p.id, p.sku, p.name, p.stock_qty, p.reorder_level, p.unit_of_measure, prev.old_qty AS previous_stock
  )
  SELECT upd.id, upd.sku, upd.name, upd.stock_qty, upd.reorder_level, upd.unit_of_measure, upd.previous_stock
  FROM upd;
END;
$$;

REVOKE ALL ON FUNCTION public.decrement_product_stock(UUID, NUMERIC) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.decrement_product_stock(UUID, NUMERIC) TO authenticated;
