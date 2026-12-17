-- Migration 0016: Add Sales Quotations, AMC Renewal Linkage, and Covering FK Indexes

-- =============================================================================
-- 1. Covering indexes for unindexed foreign keys flagged by Supabase Advisor
-- =============================================================================
CREATE INDEX IF NOT EXISTS idx_activity_logs_customer_fk
  ON public.activity_logs(customer_id) WHERE customer_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_ai_interaction_logs_employee_fk
  ON public.ai_interaction_logs(employee_id);

CREATE INDEX IF NOT EXISTS idx_interactions_customer_fk
  ON public.customer_interactions(customer_id) WHERE customer_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_interactions_lead_fk
  ON public.customer_interactions(lead_id) WHERE lead_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_interactions_opportunity_fk
  ON public.customer_interactions(opportunity_id) WHERE opportunity_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_machine_instances_customer_fk
  ON public.machine_instances(customer_id);

CREATE INDEX IF NOT EXISTS idx_service_tickets_customer_fk
  ON public.service_tickets(customer_id);

CREATE INDEX IF NOT EXISTS idx_service_visits_lead_engineer_fk
  ON public.service_visits(lead_engineer_id);

-- =============================================================================
-- 2. AMC Contract -> Renewal Opportunity linkage
-- =============================================================================
ALTER TABLE public.amc_contracts
  ADD COLUMN IF NOT EXISTS renewal_opportunity_id UUID
  REFERENCES public.sales_opportunities(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_amc_renewal_opportunity_fk
  ON public.amc_contracts(renewal_opportunity_id)
  WHERE renewal_opportunity_id IS NOT NULL;

-- =============================================================================
-- 3. Sales Quotations & Proforma Line Items
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.sales_quotes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  quote_number TEXT NOT NULL,
  opportunity_id UUID NOT NULL REFERENCES public.sales_opportunities(id) ON DELETE CASCADE,
  customer_id UUID REFERENCES public.customers(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (
    status IN ('draft', 'sent', 'accepted', 'rejected', 'expired')
  ),
  valid_until DATE,
  currency TEXT NOT NULL DEFAULT 'INR',
  tax_rate NUMERIC(5,2) NOT NULL DEFAULT 18.00 CHECK (tax_rate >= 0 AND tax_rate <= 100),
  subtotal NUMERIC(14,2) NOT NULL DEFAULT 0,
  tax_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
  total_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
  terms_notes TEXT,
  sent_at TIMESTAMPTZ,
  accepted_at TIMESTAMPTZ,
  created_by UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  deleted_at TIMESTAMPTZ,
  UNIQUE (company_id, quote_number)
);

CREATE INDEX IF NOT EXISTS idx_sales_quotes_company_opp
  ON public.sales_quotes(company_id, opportunity_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_sales_quotes_customer
  ON public.sales_quotes(customer_id) WHERE customer_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_sales_quotes_created_by
  ON public.sales_quotes(created_by);
CREATE INDEX IF NOT EXISTS idx_sales_quotes_updated_by
  ON public.sales_quotes(updated_by);

CREATE OR REPLACE TRIGGER trg_sales_quotes_updated_at
  BEFORE UPDATE ON public.sales_quotes
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

CREATE TABLE IF NOT EXISTS public.sales_quote_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  quote_id UUID NOT NULL REFERENCES public.sales_quotes(id) ON DELETE CASCADE,
  product_id UUID REFERENCES public.products(id) ON DELETE SET NULL,
  item_name TEXT NOT NULL,
  sku_snapshot TEXT,
  description TEXT,
  quantity NUMERIC(10,2) NOT NULL DEFAULT 1 CHECK (quantity > 0),
  unit_price NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (unit_price >= 0),
  discount_pct NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (discount_pct >= 0 AND discount_pct <= 100),
  line_total NUMERIC(14,2) NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_sales_quote_items_quote
  ON public.sales_quote_items(quote_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_sales_quote_items_company
  ON public.sales_quote_items(company_id);
CREATE INDEX IF NOT EXISTS idx_sales_quote_items_product
  ON public.sales_quote_items(product_id) WHERE product_id IS NOT NULL;

-- =============================================================================
-- 4. Row-Level Security for Sales Quotes
-- =============================================================================
ALTER TABLE public.sales_quotes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_quote_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY "sales_quotes_select_permitted" ON public.sales_quotes
  FOR SELECT TO authenticated
  USING (
    company_id = private.current_company_id()
    AND deleted_at IS NULL
    AND (private.has_permission('crm', 'view') OR private.has_permission('customers', 'view'))
  );

CREATE POLICY "sales_quotes_insert_permitted" ON public.sales_quotes
  FOR INSERT TO authenticated
  WITH CHECK (
    company_id = private.current_company_id()
    AND private.has_permission('crm', 'create')
  );

CREATE POLICY "sales_quotes_update_permitted" ON public.sales_quotes
  FOR UPDATE TO authenticated
  USING (
    company_id = private.current_company_id()
    AND (private.has_permission('crm', 'edit') OR created_by = private.current_employee_id())
  )
  WITH CHECK (
    company_id = private.current_company_id()
    AND (private.has_permission('crm', 'edit') OR created_by = private.current_employee_id())
  );

CREATE POLICY "sales_quote_items_select_permitted" ON public.sales_quote_items
  FOR SELECT TO authenticated
  USING (
    company_id = private.current_company_id()
    AND EXISTS (
      SELECT 1 FROM public.sales_quotes q
      WHERE q.id = quote_id AND q.company_id = private.current_company_id() AND q.deleted_at IS NULL
    )
    AND (private.has_permission('crm', 'view') OR private.has_permission('customers', 'view'))
  );

CREATE POLICY "sales_quote_items_insert_permitted" ON public.sales_quote_items
  FOR INSERT TO authenticated
  WITH CHECK (
    company_id = private.current_company_id()
    AND private.has_permission('crm', 'create')
    AND EXISTS (
      SELECT 1 FROM public.sales_quotes q
      WHERE q.id = quote_id AND q.company_id = private.current_company_id()
    )
  );

CREATE POLICY "sales_quote_items_delete_permitted" ON public.sales_quote_items
  FOR DELETE TO authenticated
  USING (
    company_id = private.current_company_id()
    AND private.has_permission('crm', 'edit')
  );
