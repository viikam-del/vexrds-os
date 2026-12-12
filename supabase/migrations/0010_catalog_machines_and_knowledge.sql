-- Migration 0010: Product Compatibility Links & Technical Knowledge Base (Phase 5)

-- =============================================================================
-- 1. Product Compatibility (Printers <-> Compatible Consumables / Spare Parts)
-- =============================================================================

CREATE TABLE public.product_compatibility (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  machine_product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  compatible_product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  compatibility_type TEXT NOT NULL DEFAULT 'consumable' CHECK (
    compatibility_type IN ('consumable', 'spare_part', 'accessory')
  ),
  notes TEXT,
  created_by UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_product_compat_pair UNIQUE (machine_product_id, compatible_product_id),
  CONSTRAINT chk_product_compat_distinct CHECK (machine_product_id <> compatible_product_id)
);

CREATE INDEX idx_product_compat_company ON public.product_compatibility(company_id);
CREATE INDEX idx_product_compat_machine ON public.product_compatibility(machine_product_id);
CREATE INDEX idx_product_compat_item ON public.product_compatibility(compatible_product_id);
CREATE INDEX idx_product_compat_created_by ON public.product_compatibility(created_by);

-- =============================================================================
-- 2. Technical Knowledge Base (kb_articles)
-- =============================================================================

CREATE TABLE public.kb_articles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  article_code TEXT NOT NULL,
  title TEXT NOT NULL,
  article_type TEXT NOT NULL DEFAULT 'troubleshooting' CHECK (
    article_type IN (
      'manual',
      'installation_guide',
      'troubleshooting',
      'technical_pdf',
      'brochure',
      'video',
      'error_code_ref',
      'sop',
      'technical_note'
    )
  ),
  product_category_code TEXT,
  brand TEXT,
  product_id UUID REFERENCES public.products(id) ON DELETE SET NULL,
  problem_category TEXT,
  error_code TEXT,
  technical_topic TEXT,
  summary TEXT,
  content_markdown TEXT NOT NULL DEFAULT '',
  video_url TEXT,
  tags TEXT[] NOT NULL DEFAULT '{}',
  is_published BOOLEAN NOT NULL DEFAULT true,
  created_by UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  deleted_at TIMESTAMPTZ,
  CONSTRAINT uq_kb_articles_company_code UNIQUE (company_id, article_code)
);

CREATE INDEX idx_kb_articles_company_filters ON public.kb_articles(
  company_id,
  article_type,
  product_category_code,
  is_published
) WHERE deleted_at IS NULL;
CREATE INDEX idx_kb_articles_product ON public.kb_articles(product_id) WHERE product_id IS NOT NULL;
CREATE INDEX idx_kb_articles_error_code ON public.kb_articles(company_id, error_code) WHERE error_code IS NOT NULL AND deleted_at IS NULL;
CREATE INDEX idx_kb_articles_created_by ON public.kb_articles(created_by);
CREATE INDEX idx_kb_articles_updated_by ON public.kb_articles(updated_by);

CREATE TRIGGER trg_kb_articles_updated_at
  BEFORE UPDATE ON public.kb_articles
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

-- =============================================================================
-- 3. RLS Policies
-- =============================================================================

ALTER TABLE public.product_compatibility ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kb_articles ENABLE ROW LEVEL SECURITY;

-- product_compatibility
CREATE POLICY "product_compat_select_permitted" ON public.product_compatibility
  FOR SELECT TO authenticated
  USING (
    company_id = private.current_company_id()
    AND (private.has_permission('catalog', 'view') OR private.has_permission('service', 'view'))
  );

CREATE POLICY "product_compat_insert_permitted" ON public.product_compatibility
  FOR INSERT TO authenticated
  WITH CHECK (
    company_id = private.current_company_id()
    AND (private.has_permission('catalog', 'edit') OR private.has_permission('catalog', 'create'))
  );

CREATE POLICY "product_compat_delete_permitted" ON public.product_compatibility
  FOR DELETE TO authenticated
  USING (
    company_id = private.current_company_id()
    AND private.has_permission('catalog', 'edit')
  );

-- kb_articles
CREATE POLICY "kb_articles_select_permitted" ON public.kb_articles
  FOR SELECT TO authenticated
  USING (
    company_id = private.current_company_id()
    AND deleted_at IS NULL
    AND (private.has_permission('catalog', 'view') OR private.has_permission('service', 'view'))
  );

CREATE POLICY "kb_articles_insert_permitted" ON public.kb_articles
  FOR INSERT TO authenticated
  WITH CHECK (
    company_id = private.current_company_id()
    AND (
      private.has_permission('catalog', 'create')
      OR private.has_permission('catalog', 'edit')
      OR private.has_permission('service', 'edit')
    )
  );

CREATE POLICY "kb_articles_update_permitted" ON public.kb_articles
  FOR UPDATE TO authenticated
  USING (
    company_id = private.current_company_id()
    AND (
      private.has_permission('catalog', 'edit')
      OR (private.has_permission('catalog', 'create') AND created_by = private.current_employee_id())
      OR (private.has_permission('service', 'edit') AND created_by = private.current_employee_id())
    )
  )
  WITH CHECK (
    company_id = private.current_company_id()
    AND (
      private.has_permission('catalog', 'edit')
      OR (private.has_permission('catalog', 'create') AND created_by = private.current_employee_id())
      OR (private.has_permission('service', 'edit') AND created_by = private.current_employee_id())
    )
  );
