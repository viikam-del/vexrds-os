import { GoogleGenAI } from "@google/genai";
import type { AuthContext } from "@/core/auth/context";
import { hasPermission } from "@/core/auth/permissions";
import { createServerSupabaseClient } from "@/core/db/server";
import type { KbMediaLink } from "@/core/db/types";

export interface GroundedCitation {
  kind: "kb_article" | "machine" | "service_ticket" | "product";
  code: string;
  title: string;
  href: string;
  snippet: string;
}

export interface GroundedAssistantReply {
  answer: string;
  provider: "gemini" | "gemini-4-hydrogen" | "local-grounded";
  citations: GroundedCitation[];
  fallbackReason?: string;
}

export interface AssistantChatTurn {
  role: "user" | "assistant";
  text: string;
}

const STOP_WORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "how",
  "what",
  "when",
  "where",
  "which",
  "does",
  "have",
  "are",
  "can",
  "you",
  "our",
  "this",
  "that",
  "from",
  "into",
  "was",
  "were",
  "been",
  "about",
  "please",
  "tell",
  "show",
  "find",
  "help",
  "fix",
  "issue",
]);

export function tokenizeSearchQuery(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\-_\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t))
    .slice(0, 10);
}

export function scoreTextMatch(text: string, tokens: string[]): number {
  if (tokens.length === 0) return 0;
  const lower = text.toLowerCase();
  let score = 0;
  for (const tok of tokens) {
    if (lower.includes(tok)) {
      score += tok.length >= 4 ? 3 : 1;
    }
  }
  return score;
}

export async function answerGroundedQuery(
  ctx: AuthContext,
  params: {
    question: string;
    machineId?: string | null;
    customerId?: string | null;
    history?: AssistantChatTurn[];
  }
): Promise<GroundedAssistantReply> {
  const supabase = await createServerSupabaseClient();
  const canViewCatalog =
    hasPermission(ctx.permissions, "catalog", "view") ||
    hasPermission(ctx.permissions, "service", "view");
  const canViewService = hasPermission(ctx.permissions, "service", "view");
  const canViewCrm = hasPermission(ctx.permissions, "crm", "view");

  // Combine current question with last user turn so follow-ups preserve topic context
  const lastUserTurn = [...(params.history ?? [])]
    .reverse()
    .find((t) => t.role === "user")?.text;
  const combinedForSearch = lastUserTurn
    ? `${params.question} ${lastUserTurn}`
    : params.question;
  const tokens = tokenizeSearchQuery(combinedForSearch);

  const [kbRes, kbAttachmentsRes, productsRes, machinesRes, ticketsRes, oppsRes] =
    await Promise.all([
      canViewCatalog
        ? supabase
            .from("kb_articles")
            .select(
              "id, article_code, title, article_type, brand, error_code, problem_category, technical_topic, summary, content_markdown, video_url, media_links, tags"
            )
            .eq("company_id", ctx.company.id)
            .is("deleted_at", null)
            .order("updated_at", { ascending: false })
            .limit(120)
        : Promise.resolve({ data: [] }),
      canViewCatalog
        ? supabase
            .from("attachments")
            .select("entity_id, file_name, mime_type")
            .eq("company_id", ctx.company.id)
            .eq("entity_type", "kb_document")
            .is("deleted_at", null)
            .limit(250)
        : Promise.resolve({ data: [] }),
      canViewCatalog
        ? supabase
            .from("products")
            .select("id, sku, name, brand, model, product_type, description, specifications")
            .eq("company_id", ctx.company.id)
            .is("deleted_at", null)
            .limit(100)
        : Promise.resolve({ data: [] }),
      canViewCatalog || hasPermission(ctx.permissions, "customers", "view")
        ? supabase
            .from("machine_instances")
            .select(
              `
              id, machine_code, brand, model_name, serial_number, operational_status,
              installation_date, warranty_end_date, notes,
              customer:customers!machine_instances_customer_id_fkey (business_name),
              installation_engineer:employees!machine_instances_installation_engineer_id_fkey (full_name)
            `
            )
            .eq("company_id", ctx.company.id)
            .is("deleted_at", null)
            .order("created_at", { ascending: false })
            .limit(100)
        : Promise.resolve({ data: [] }),
      canViewService
        ? supabase
            .from("service_tickets")
            .select(
              "id, ticket_number, machine_id, machine_serial_snapshot, service_category_code, status_code, problem_description, reported_at"
            )
            .eq("company_id", ctx.company.id)
            .is("deleted_at", null)
            .order("reported_at", { ascending: false })
            .limit(100)
        : Promise.resolve({ data: [] }),
      canViewCrm
        ? supabase
            .from("sales_opportunities")
            .select("id, stage_code, estimated_value")
            .eq("company_id", ctx.company.id)
            .is("deleted_at", null)
        : Promise.resolve({ data: [] }),
    ]);

  // Group KB attached filenames (PDF brochures, photos, videos) per KB article
  const kbFilesByArticle = new Map<string, string[]>();
  for (const att of (kbAttachmentsRes.data ?? []) as Array<{
    entity_id: string;
    file_name: string;
    mime_type: string;
  }>) {
    const list = kbFilesByArticle.get(att.entity_id) ?? [];
    list.push(att.file_name);
    kbFilesByArticle.set(att.entity_id, list);
  }

  // Fetch field visit resolutions, parts replaced & service report recommendations for recent/matched tickets
  const ticketRows = (ticketsRes.data ?? []) as Array<{
    id: string;
    ticket_number: string;
    machine_id: string | null;
    machine_serial_snapshot: string | null;
    service_category_code: string;
    status_code: string;
    problem_description: string;
    reported_at: string;
  }>;

  const visitsByTicket = new Map<
    string,
    Array<{
      diagnosis: string | null;
      technical_findings: string | null;
      work_performed: string | null;
      visit_status: string;
      service_end_at: string | null;
      parts_used: Array<{ part_name: string; part_number: string; quantity: number }>;
      reports: Array<{ report_number: string; recommendations: string | null }>;
    }>
  >();

  if (canViewService && ticketRows.length > 0) {
    const ticketIds = ticketRows.map((t) => t.id);
    const { data: visitsData } = await supabase
      .from("service_visits")
      .select(
        `
        ticket_id, diagnosis, technical_findings, work_performed, visit_status, service_end_at,
        parts_used:visit_parts_used (part_name, part_number, quantity),
        reports:service_reports (report_number, recommendations)
      `
      )
      .eq("company_id", ctx.company.id)
      .in("ticket_id", ticketIds)
      .order("visit_number", { ascending: false });

    for (const v of (visitsData ?? []) as Array<{
      ticket_id: string;
      diagnosis: string | null;
      technical_findings: string | null;
      work_performed: string | null;
      visit_status: string;
      service_end_at: string | null;
      parts_used: Array<{ part_name: string; part_number: string; quantity: number }>;
      reports: Array<{ report_number: string; recommendations: string | null }>;
    }>) {
      const existing = visitsByTicket.get(v.ticket_id) ?? [];
      existing.push(v);
      visitsByTicket.set(v.ticket_id, existing);
    }
  }

  const citations: GroundedCitation[] = [];
  const contextBlocks: string[] = [];

  // 1. Score & select KB Articles (including brochures, videos, Drive links & attached filenames)
  const kbRows = (kbRes.data ?? []) as Array<{
    id: string;
    article_code: string;
    title: string;
    article_type: string;
    brand: string | null;
    error_code: string | null;
    problem_category: string | null;
    technical_topic: string | null;
    summary: string | null;
    content_markdown: string;
    video_url: string | null;
    media_links?: KbMediaLink[];
    tags: string[];
  }>;

  const scoredKb = kbRows
    .map((k) => {
      const files = kbFilesByArticle.get(k.id) ?? [];
      const linksText = (k.media_links ?? [])
        .map((l) => `${l.label} ${l.kind}`)
        .join(" ");
      return {
        row: k,
        files,
        score: scoreTextMatch(
          [
            k.article_code,
            k.title,
            k.article_type,
            k.error_code ?? "",
            k.brand ?? "",
            k.problem_category ?? "",
            k.technical_topic ?? "",
            k.summary ?? "",
            k.content_markdown,
            k.tags.join(" "),
            files.join(" "),
            linksText,
          ].join(" "),
          tokens
        ),
      };
    })
    .filter((x) => x.score > 0 || tokens.length === 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);

  for (const { row, files } of scoredKb) {
    const linksSummary = [
      row.video_url ? `Video/Link: ${row.video_url}` : "",
      ...(row.media_links ?? []).map((l) => `${l.label}: ${l.url}`),
    ].filter(Boolean);
    const mediaNote = [
      files.length > 0 ? `Files: ${files.join(", ")}` : "",
      linksSummary.length > 0 ? linksSummary.join(" | ") : "",
    ]
      .filter(Boolean)
      .join(" · ");

    citations.push({
      kind: "kb_article",
      code: row.article_code,
      title: row.title,
      href: `/knowledge/${row.id}`,
      snippet:
        (row.summary || row.content_markdown || mediaNote).slice(0, 180) ||
        `${row.article_type.replace(/_/g, " ")} document`,
    });
    contextBlocks.push(
      `[KB ${row.article_code}] ${row.title} (Type: ${row.article_type}${
        row.error_code ? `, Error Code: ${row.error_code}` : ""
      }${row.brand ? `, Brand: ${row.brand}` : ""}): ${row.summary ?? ""}\n${row.content_markdown.slice(
        0,
        900
      )}${mediaNote ? `\nAttached Media/Links: ${mediaNote}` : ""}`
    );
  }

  // 2. Score & select Service Tickets WITH full resolved diagnosis, work performed, parts & recommendations
  const scoredTickets = ticketRows
    .map((t) => {
      const visits = visitsByTicket.get(t.id) ?? [];
      const visitText = visits
        .map((v) =>
          [
            v.diagnosis ?? "",
            v.technical_findings ?? "",
            v.work_performed ?? "",
            v.parts_used.map((p) => `${p.part_name} ${p.part_number}`).join(" "),
            v.reports.map((r) => `${r.report_number} ${r.recommendations ?? ""}`).join(" "),
          ].join(" ")
        )
        .join(" ");

      let score = scoreTextMatch(
        `${t.ticket_number} ${t.service_category_code} ${t.machine_serial_snapshot ?? ""} ${t.problem_description} ${visitText}`,
        tokens
      );
      if (params.machineId && t.machine_id === params.machineId) {
        score += 5;
      }
      // Prefer resolved/closed tickets that carry actual fixes
      const isResolved = ["resolved", "closed"].includes(t.status_code);
      if (score > 0 && isResolved && visitText.trim().length > 0) {
        score += 2;
      }
      return { row: t, visits, score, isResolved };
    })
    .filter((x) => x.score > 0 || (params.machineId && x.row.machine_id === params.machineId))
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);

  for (const { row: t, visits } of scoredTickets) {
    const resolutionSummaries = visits
      .map((v) => {
        const parts = v.parts_used
          .map((p) => `${p.part_name}${p.part_number ? ` (${p.part_number})` : ""} x${p.quantity}`)
          .join(", ");
        const recs = v.reports
          .map((r) => (r.recommendations ? `${r.report_number}: ${r.recommendations}` : r.report_number))
          .join("; ");
        return [
          v.diagnosis ? `Diagnosis: ${v.diagnosis}` : "",
          v.technical_findings ? `Findings: ${v.technical_findings}` : "",
          v.work_performed ? `Resolution / Work Performed: ${v.work_performed}` : "",
          parts ? `Parts Used: ${parts}` : "",
          recs ? `Report/Recommendations: ${recs}` : "",
        ]
          .filter(Boolean)
          .join(" | ");
      })
      .filter(Boolean);

    const bestSnippet =
      resolutionSummaries[0] || t.problem_description.slice(0, 180);

    citations.push({
      kind: "service_ticket",
      code: t.ticket_number,
      title: `${t.service_category_code.replace(/_/g, " ")} (${t.status_code.replace(/_/g, " ")})`,
      href: `/service/tickets?ticket=${t.id}`,
      snippet: bestSnippet.slice(0, 180),
    });

    contextBlocks.push(
      `[TICKET ${t.ticket_number}] Category: ${t.service_category_code}, Status: ${
        t.status_code
      }\nProblem: ${t.problem_description}${
        resolutionSummaries.length > 0
          ? `\nField Resolution Details:\n${resolutionSummaries.join("\n")}`
          : ""
      }`
    );
  }

  // 3. Score & select Machine Instances & Installation Records
  const machineRows = (machinesRes.data ?? []) as unknown as Array<{
    id: string;
    machine_code: string;
    brand: string;
    model_name: string;
    serial_number: string | null;
    operational_status: string;
    installation_date: string | null;
    warranty_end_date: string | null;
    notes: string | null;
    customer: { business_name: string } | null;
    installation_engineer: { full_name: string } | null;
  }>;

  const matchedMachines = machineRows
    .map((m) => ({
      row: m,
      score:
        (params.machineId && m.id === params.machineId ? 10 : 0) +
        scoreTextMatch(
          `${m.machine_code} ${m.brand} ${m.model_name} ${m.serial_number ?? ""} ${
            m.customer?.business_name ?? ""
          } ${m.notes ?? ""}`,
          tokens
        ),
    }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 4);

  for (const { row: m } of matchedMachines) {
    citations.push({
      kind: "machine",
      code: m.machine_code,
      title: `${m.brand} ${m.model_name}`,
      href: `/machines/${m.id}`,
      snippet: `${m.customer?.business_name ?? "Customer"}${
        m.installation_date ? ` · Installed ${m.installation_date}` : ""
      }${m.serial_number ? ` · SN ${m.serial_number}` : ""}`,
    });
    contextBlocks.push(
      `[MACHINE ${m.machine_code}] ${m.brand} ${m.model_name} (Customer: ${
        m.customer?.business_name ?? "N/A"
      }, SN: ${m.serial_number ?? "N/A"}, Status: ${
        m.operational_status
      }, Installed: ${m.installation_date ?? "N/A"}, Engineer: ${
        m.installation_engineer?.full_name ?? "N/A"
      }, Warranty Ends: ${m.warranty_end_date ?? "N/A"}). Notes: ${m.notes ?? "None"}`
    );
  }

  // 4. Score & select Catalogue Products
  const productRows = (productsRes.data ?? []) as Array<{
    id: string;
    sku: string;
    name: string;
    brand: string;
    model: string;
    product_type: string;
    description: string | null;
    specifications: Record<string, string | number | boolean> | null;
  }>;

  const matchedProducts = productRows
    .map((p) => ({
      row: p,
      score: scoreTextMatch(
        `${p.sku} ${p.name} ${p.brand} ${p.model} ${p.description ?? ""} ${JSON.stringify(
          p.specifications ?? {}
        )}`,
        tokens
      ),
    }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 4);

  for (const { row: p } of matchedProducts) {
    citations.push({
      kind: "product",
      code: p.sku,
      title: p.name,
      href: `/catalog/${p.id}`,
      snippet: `${p.brand} ${p.model} (${p.product_type.replace(/_/g, " ")})`,
    });
    contextBlocks.push(
      `[PRODUCT ${p.sku}] ${p.name} (${p.brand} ${p.model}, ${p.product_type}) - ${
        p.description ?? ""
      }${p.specifications ? ` Specs: ${JSON.stringify(p.specifications)}` : ""}`
    );
  }

  // Live snapshot summary
  const openTicketsCount = ticketRows.filter(
    (t) => t.status_code !== "resolved" && t.status_code !== "closed"
  ).length;
  const resolvedTicketsCount = ticketRows.filter(
    (t) => t.status_code === "resolved" || t.status_code === "closed"
  ).length;
  const activeOpps = (
    (oppsRes.data ?? []) as Array<{ stage_code: string; estimated_value: number }>
  ).filter((o) => o.stage_code !== "won" && o.stage_code !== "lost");
  const pipelineValue = activeOpps.reduce(
    (sum, o) => sum + Number(o.estimated_value ?? 0),
    0
  );

  const pulseSummary = `Live Company Snapshot: ${
    canViewService
      ? `${openTicketsCount} open / ${resolvedTicketsCount} resolved service tickets`
      : "Service metrics restricted"
  }; ${kbRows.length} KB docs indexed; ${
    canViewCrm
      ? `${activeOpps.length} active CRM opportunities (${ctx.company.currency} ${pipelineValue.toLocaleString()})`
      : "CRM metrics restricted"
  }.`;

  const historyText = (params.history ?? [])
    .slice(-6)
    .map((h) => `${h.role === "user" ? "User" : "Assistant"}: ${h.text}`)
    .join("\n");

  const systemPrompt =
    "You are the Company OS Knowledge & Field Resolution Chatbot for an industrial printing machinery company (DTF, UV, Sublimation printers & consumables). Answer clearly and concisely using ONLY the grounded Knowledge Base manuals/brochures, previously resolved service ticket fixes/parts, machine installation histories, product specs, and live metrics provided. Cite codes like [KB-0001], [SRV-2026-0001], [MCH-2026-0001], or [SKU] so team members can click straight to the source. If no matching record exists, say so honestly instead of guessing.";

  const userPrompt = [
    historyText ? `Recent Conversation:\n${historyText}` : "",
    `Current Question: ${params.question}`,
    pulseSummary,
    `Grounded Company Context:\n${
      contextBlocks.length > 0
        ? contextBlocks.join("\n\n")
        : "No matching KB articles, brochures, machines, or resolved service tickets found."
    }`,
  ]
    .filter(Boolean)
    .join("\n\n");

  let answer = "";
  let provider: GroundedAssistantReply["provider"] = "local-grounded";
  let fallbackReason: string | undefined;

  const apiKey = process.env.GEMINI_API_KEY;
  if (apiKey) {
    const client = new GoogleGenAI({ apiKey });
    try {
      const response = await client.models.generateContent({
        model: "gemini-2.5-flash",
        contents: userPrompt,
        config: {
          systemInstruction: systemPrompt,
          temperature: 0.2,
        },
      });
      if (response.text) {
        answer = response.text;
        provider = "gemini";
      }
    } catch (primaryErr) {
      try {
        const interaction = await client.interactions.create({
          model: "gemini-4-hydrogen",
          system_instruction: systemPrompt,
          input: userPrompt,
          store: false,
        });
        if (interaction.output_text) {
          answer = interaction.output_text;
          provider = "gemini-4-hydrogen";
        }
      } catch (secondaryErr) {
        console.warn("[assistant] Gemini calls failed, using grounded fallback:", {
          primaryErr,
          secondaryErr,
        });
        fallbackReason =
          "Gemini model unavailable for this request; answered directly from company KB & resolved service records.";
      }
    }
  }

  if (!answer) {
    if (citations.length === 0) {
      answer = `I couldn't find any Knowledge Base articles, brochures, machines, or resolved service tickets matching "${params.question}".\n\nTry mentioning an error code (e.g. ERR-014), machine model (DTF / UV), serial number, or ticket number — or add an SOP/brochure in Knowledge Base so I can answer it next time.\n\n(${pulseSummary})`;
    } else {
      const kbHighlights = scoredKb
        .map(({ row, files }) => {
          const mediaInfo = files.length > 0 ? ` [Files: ${files.join(", ")}]` : "";
          return `• [${row.article_code}] ${row.title}${
            row.error_code ? ` (Error: ${row.error_code})` : ""
          }: ${(row.summary || row.content_markdown).slice(0, 220)}${mediaInfo}`;
        })
        .join("\n");

      const ticketHighlights = scoredTickets
        .map(({ row: t, visits }) => {
          const fix = visits.find((v) => v.work_performed || v.diagnosis);
          const fixNote = fix
            ? [
                fix.diagnosis ? `Diagnosis: ${fix.diagnosis}` : "",
                fix.work_performed ? `Fix: ${fix.work_performed}` : "",
                fix.parts_used.length > 0
                  ? `Parts: ${fix.parts_used.map((p) => `${p.part_name} x${p.quantity}`).join(", ")}`
                  : "",
              ]
                .filter(Boolean)
                .join(" · ")
            : t.problem_description.slice(0, 140);
          return `• [${t.ticket_number}] (${t.status_code.replace(/_/g, " ")}) — ${fixNote}`;
        })
        .join("\n");

      const machineHighlights = matchedMachines
        .map(
          ({ row: m }) =>
            `• [${m.machine_code}] ${m.brand} ${m.model_name} (${
              m.customer?.business_name ?? "Customer"
            }${m.installation_date ? `, Installed ${m.installation_date}` : ""})`
        )
        .join("\n");

      answer = [
        `Here's what I found across ${citations.length} company record(s):`,
        kbHighlights ? `\nKnowledge Base & Brochures:\n${kbHighlights}` : "",
        ticketHighlights ? `\nService Tickets & Resolved Fixes:\n${ticketHighlights}` : "",
        machineHighlights ? `\nMatching Machines:\n${machineHighlights}` : "",
        `\n${pulseSummary}`,
      ]
        .filter(Boolean)
        .join("\n");
    }
  }

  await supabase.from("ai_interaction_logs").insert({
    company_id: ctx.company.id,
    employee_id: ctx.employee.id,
    mode: "assistant_qa",
    provider,
    prompt_summary: params.question.slice(0, 200),
    citations: citations.map((c) => ({
      kind: c.kind,
      code: c.code,
      title: c.title,
      href: c.href,
    })),
  });

  return {
    answer,
    provider,
    citations,
    ...(fallbackReason ? { fallbackReason } : {}),
  };
}
