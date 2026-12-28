-- Migration 0018: Knowledge Base media storage (PDFs, images, videos), Google Drive links, and public share portal

-- =============================================================================
-- 1. Expand knowledge-base storage bucket MIME types (keep 50 MB limit)
-- =============================================================================
UPDATE storage.buckets
SET
  file_size_limit = 52428800,
  allowed_mime_types = ARRAY[
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif',
    'application/pdf',
    'video/mp4',
    'video/quicktime',
    'video/webm'
  ]
WHERE id = 'knowledge-base';

-- =============================================================================
-- 2. Add media_links JSONB array on kb_articles for Google Drive & external links
-- =============================================================================
ALTER TABLE public.kb_articles
  ADD COLUMN IF NOT EXISTS media_links JSONB NOT NULL DEFAULT '[]'::jsonb;

-- =============================================================================
-- 3. Extend customer_share_links to support kb_document public sharing
-- =============================================================================
ALTER TABLE public.customer_share_links
  DROP CONSTRAINT IF EXISTS customer_share_links_entity_type_check;

ALTER TABLE public.customer_share_links
  ADD CONSTRAINT customer_share_links_entity_type_check
  CHECK (entity_type IN ('service_visit_report', 'service_ticket', 'kb_document'));

DROP POLICY IF EXISTS "share_links_select_company" ON public.customer_share_links;
CREATE POLICY "share_links_select_company" ON public.customer_share_links
  FOR SELECT TO authenticated
  USING (
    company_id = private.current_company_id()
    AND (
      (entity_type = 'kb_document' AND (
        private.has_permission('catalog', 'view')
        OR private.has_permission('crm', 'view')
        OR private.has_permission('service', 'view')
      ))
      OR (entity_type <> 'kb_document' AND (
        private.has_permission('service', 'view')
        OR private.has_permission('customers', 'view')
      ))
    )
  );

DROP POLICY IF EXISTS "share_links_insert_permitted" ON public.customer_share_links;
CREATE POLICY "share_links_insert_permitted" ON public.customer_share_links
  FOR INSERT TO authenticated
  WITH CHECK (
    company_id = private.current_company_id()
    AND (
      (entity_type = 'kb_document' AND (
        private.has_permission('catalog', 'view')
        OR private.has_permission('crm', 'view')
        OR private.has_permission('service', 'view')
      ))
      OR (entity_type <> 'kb_document' AND (
        private.has_permission('service', 'edit')
        OR private.has_permission('service', 'view')
      ))
    )
  );

-- =============================================================================
-- 4. Safe token-gated reader for /share/kb/[token] (service_role only)
-- =============================================================================
CREATE OR REPLACE FUNCTION public.get_shared_kb_document(p_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_link public.customer_share_links%ROWTYPE;
  v_article public.kb_articles%ROWTYPE;
  v_company public.companies%ROWTYPE;
  v_product_name TEXT;
  v_product_sku TEXT;
  v_attachments JSONB;
BEGIN
  SELECT * INTO v_link
  FROM public.customer_share_links
  WHERE token = p_token
    AND entity_type = 'kb_document'
    AND expires_at > timezone('utc', now())
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT * INTO v_article
  FROM public.kb_articles
  WHERE id = v_link.entity_id
    AND company_id = v_link.company_id
    AND deleted_at IS NULL
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  UPDATE public.customer_share_links
  SET view_count = view_count + 1
  WHERE id = v_link.id;

  SELECT * INTO v_company FROM public.companies WHERE id = v_link.company_id;

  IF v_article.product_id IS NOT NULL THEN
    SELECT name, sku INTO v_product_name, v_product_sku
    FROM public.products
    WHERE id = v_article.product_id AND company_id = v_link.company_id AND deleted_at IS NULL;
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', a.id,
        'bucket_name', a.bucket_name,
        'storage_path', a.storage_path,
        'file_name', a.file_name,
        'mime_type', a.mime_type,
        'size_bytes', a.size_bytes
      )
      ORDER BY a.created_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_attachments
  FROM public.attachments a
  WHERE a.company_id = v_link.company_id
    AND a.entity_type = 'kb_document'
    AND a.entity_id = v_article.id
    AND a.deleted_at IS NULL;

  RETURN jsonb_build_object(
    'companyName', COALESCE(v_company.name, 'Company OS'),
    'companyPhone', v_company.contact_phone,
    'companyEmail', v_company.contact_email,
    'articleCode', v_article.article_code,
    'title', v_article.title,
    'articleType', v_article.article_type,
    'brand', v_article.brand,
    'productName', v_product_name,
    'productSku', v_product_sku,
    'summary', v_article.summary,
    'contentMarkdown', CASE WHEN v_article.article_type = 'sop' THEN NULL ELSE NULLIF(v_article.content_markdown, '') END,
    'videoUrl', v_article.video_url,
    'mediaLinks', COALESCE(v_article.media_links, '[]'::jsonb),
    'attachments', v_attachments,
    'expiresAt', v_link.expires_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_shared_kb_document(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_shared_kb_document(TEXT) TO service_role;
