-- Migration 0015: Offline parts idempotency & Customer Share Portal acknowledgement/rating

ALTER TABLE public.visit_parts_used
  ADD COLUMN IF NOT EXISTS client_sync_id TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS uq_visit_parts_company_sync_id
  ON public.visit_parts_used(company_id, client_sync_id)
  WHERE client_sync_id IS NOT NULL;

ALTER TABLE public.service_visits
  ADD COLUMN IF NOT EXISTS customer_rating INTEGER CHECK (customer_rating BETWEEN 1 AND 5);

-- Refresh share report reader to include customerRating
CREATE OR REPLACE FUNCTION public.get_shared_service_report(p_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_link public.customer_share_links%ROWTYPE;
  v_visit public.service_visits%ROWTYPE;
  v_ticket public.service_tickets%ROWTYPE;
  v_company public.companies%ROWTYPE;
  v_customer_name TEXT;
  v_machine_label TEXT;
  v_serial TEXT;
  v_engineer_name TEXT;
  v_parts JSONB;
  v_report public.service_reports%ROWTYPE;
BEGIN
  SELECT * INTO v_link
  FROM public.customer_share_links
  WHERE token = p_token AND expires_at > timezone('utc', now())
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  UPDATE public.customer_share_links
  SET view_count = view_count + 1
  WHERE id = v_link.id;

  SELECT * INTO v_company FROM public.companies WHERE id = v_link.company_id;

  IF v_link.entity_type = 'service_visit_report' THEN
    SELECT * INTO v_visit FROM public.service_visits WHERE id = v_link.entity_id;
    IF NOT FOUND THEN RETURN NULL; END IF;
    SELECT * INTO v_ticket FROM public.service_tickets WHERE id = v_visit.ticket_id;
  ELSE
    SELECT * INTO v_ticket FROM public.service_tickets WHERE id = v_link.entity_id;
    IF NOT FOUND THEN RETURN NULL; END IF;
    SELECT * INTO v_visit
    FROM public.service_visits
    WHERE ticket_id = v_ticket.id
    ORDER BY visit_number DESC
    LIMIT 1;
  END IF;

  SELECT business_name INTO v_customer_name FROM public.customers WHERE id = v_ticket.customer_id;
  SELECT COALESCE(NULLIF(trim(brand || ' ' || model_name), ''), machine_code), serial_number
    INTO v_machine_label, v_serial
  FROM public.machine_instances
  WHERE id = v_ticket.machine_id;

  SELECT full_name INTO v_engineer_name
  FROM public.employees
  WHERE id = COALESCE(v_visit.lead_engineer_id, v_ticket.primary_engineer_id);

  IF v_visit.id IS NOT NULL THEN
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'part_name', part_name,
      'part_number', part_number,
      'quantity', quantity
    )), '[]'::jsonb) INTO v_parts
    FROM public.visit_parts_used
    WHERE visit_id = v_visit.id;

    SELECT * INTO v_report
    FROM public.service_reports
    WHERE visit_id = v_visit.id
    ORDER BY generated_at DESC
    LIMIT 1;
  ELSE
    v_parts := '[]'::jsonb;
  END IF;

  RETURN jsonb_build_object(
    'companyName', v_company.name,
    'companyPhone', v_company.contact_phone,
    'companyEmail', v_company.contact_email,
    'ticketNumber', v_ticket.ticket_number,
    'serviceCategory', v_ticket.service_category_code,
    'status', v_ticket.status_code,
    'reportedAt', v_ticket.reported_at,
    'problemDescription', v_ticket.problem_description,
    'customerName', COALESCE(v_customer_name, 'Customer'),
    'machineLabel', COALESCE(v_machine_label, 'Printing Equipment'),
    'serialNumber', COALESCE(v_serial, v_ticket.machine_serial_snapshot, '—'),
    'engineerName', COALESCE(v_engineer_name, 'Assigned Engineer'),
    'visitNumber', COALESCE(v_visit.visit_number, 1),
    'visitStatus', COALESCE(v_visit.visit_status, v_ticket.status_code),
    'scheduledStartAt', v_visit.scheduled_start_at,
    'serviceEndAt', v_visit.service_end_at,
    'diagnosis', v_visit.diagnosis,
    'technicalFindings', v_visit.technical_findings,
    'workPerformed', v_visit.work_performed,
    'customerAcknowledgedBy', v_visit.customer_acknowledged_by,
    'customerConfirmed', COALESCE(v_visit.customer_confirmed, false),
    'customerFeedback', v_visit.customer_feedback,
    'customerRating', v_visit.customer_rating,
    'customerSignatureDataUrl', v_visit.customer_signature_data_url,
    'reportNumber', v_report.report_number,
    'recommendations', v_report.recommendations,
    'partsUsed', v_parts,
    'expiresAt', v_link.expires_at
  );
END;
$$;

-- Token-gated customer sign-off & feedback submission for /share/[token]
CREATE OR REPLACE FUNCTION public.submit_shared_service_feedback(
  p_token TEXT,
  p_acknowledged_by TEXT,
  p_rating INTEGER DEFAULT NULL,
  p_feedback TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_link public.customer_share_links%ROWTYPE;
  v_visit public.service_visits%ROWTYPE;
  v_ticket public.service_tickets%ROWTYPE;
  v_name TEXT;
  v_notify_emp UUID;
BEGIN
  v_name := trim(COALESCE(p_acknowledged_by, ''));
  IF length(v_name) < 2 THEN
    RAISE EXCEPTION 'Please enter the signing representative name.';
  END IF;

  IF p_rating IS NOT NULL AND (p_rating < 1 OR p_rating > 5) THEN
    RAISE EXCEPTION 'Rating must be between 1 and 5.';
  END IF;

  SELECT * INTO v_link
  FROM public.customer_share_links
  WHERE token = p_token AND expires_at > timezone('utc', now())
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Share link has expired or is invalid.';
  END IF;

  IF v_link.entity_type = 'service_visit_report' THEN
    SELECT * INTO v_visit FROM public.service_visits WHERE id = v_link.entity_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Service visit not found.'; END IF;
    SELECT * INTO v_ticket FROM public.service_tickets WHERE id = v_visit.ticket_id;
  ELSE
    SELECT * INTO v_ticket FROM public.service_tickets WHERE id = v_link.entity_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Service ticket not found.'; END IF;
    SELECT * INTO v_visit
    FROM public.service_visits
    WHERE ticket_id = v_ticket.id
    ORDER BY visit_number DESC
    LIMIT 1;
    IF NOT FOUND THEN RAISE EXCEPTION 'No service visit recorded yet.'; END IF;
  END IF;

  UPDATE public.service_visits
  SET
    customer_confirmed = true,
    customer_acknowledged_by = v_name,
    customer_acknowledged_at = COALESCE(customer_acknowledged_at, timezone('utc', now())),
    customer_rating = COALESCE(p_rating, customer_rating),
    customer_feedback = COALESCE(NULLIF(trim(COALESCE(p_feedback, '')), ''), customer_feedback)
  WHERE id = v_visit.id;

  v_notify_emp := COALESCE(v_visit.lead_engineer_id, v_ticket.primary_engineer_id);
  IF v_notify_emp IS NOT NULL THEN
    INSERT INTO public.notifications (
      company_id,
      recipient_employee_id,
      type,
      title,
      body,
      entity_type,
      entity_id,
      action_url
    )
    VALUES (
      v_link.company_id,
      v_notify_emp,
      'customer_signoff',
      'Customer Signed Off: ' || v_ticket.ticket_number,
      v_name || ' confirmed Visit #' || v_visit.visit_number ||
        CASE WHEN p_rating IS NOT NULL THEN ' (' || p_rating || '/5)' ELSE '' END,
      'service_ticket',
      v_ticket.id,
      '/service/tickets?ticket=' || v_ticket.id::text
    );
  END IF;

  RETURN jsonb_build_object('ok', true, 'visitId', v_visit.id);
END;
$$;

REVOKE ALL ON FUNCTION public.submit_shared_service_feedback(TEXT, TEXT, INTEGER, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_shared_service_feedback(TEXT, TEXT, INTEGER, TEXT) TO anon, authenticated;
