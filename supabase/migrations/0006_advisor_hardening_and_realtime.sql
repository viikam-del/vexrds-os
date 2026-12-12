-- Migration 0006: Security & performance advisor hardening + Realtime publication

-- 1. Move pg_trgm out of public into extensions schema
CREATE SCHEMA IF NOT EXISTS extensions;
ALTER EXTENSION pg_trgm SET SCHEMA extensions;

-- 2. Add covering indexes for all remaining foreign keys
CREATE INDEX IF NOT EXISTS idx_activity_logs_actor ON public.activity_logs(actor_employee_id);
CREATE INDEX IF NOT EXISTS idx_approval_requests_approver ON public.approval_requests(approver_id);
CREATE INDEX IF NOT EXISTS idx_approval_requests_requested_by ON public.approval_requests(requested_by);
CREATE INDEX IF NOT EXISTS idx_attachments_uploaded_by ON public.attachments(uploaded_by);
CREATE INDEX IF NOT EXISTS idx_customer_contacts_created_by ON public.customer_contacts(created_by);
CREATE INDEX IF NOT EXISTS idx_customer_locations_created_by ON public.customer_locations(created_by);
CREATE INDEX IF NOT EXISTS idx_customer_locations_site_contact ON public.customer_locations(site_contact_id);
CREATE INDEX IF NOT EXISTS idx_customers_created_by ON public.customers(created_by);
CREATE INDEX IF NOT EXISTS idx_customers_updated_by ON public.customers(updated_by);
CREATE INDEX IF NOT EXISTS idx_emp_perm_overrides_perm ON public.employee_permission_overrides(permission_id);
CREATE INDEX IF NOT EXISTS idx_unavailability_approved_by ON public.employee_unavailability(approved_by);
CREATE INDEX IF NOT EXISTS idx_unavailability_employee ON public.employee_unavailability(employee_id);
CREATE INDEX IF NOT EXISTS idx_record_comments_author ON public.record_comments(author_id);

-- 3. Enable Realtime for notifications inbox
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'notifications'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
  END IF;
END $$;
