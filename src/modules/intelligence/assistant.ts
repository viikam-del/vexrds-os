import { GoogleGenAI } from "@google/genai";
import type { AuthContext } from "@/core/auth/context";
import { hasPermission } from "@/core/auth/permissions";
import { createServerSupabaseClient } from "@/core/db/server";

export interface GroundedCitation {
  kind: "kb_article" | "machine" | "service_ticket" | "product";
  code: string;
  title: string;
  href: string;
  snippet: string;
}

export interface GroundedAssistantReply {
  answer: string;
  provider: "gemini-4-hydrogen" | "local-grounded";
  citations: GroundedCitation[];
  fallbackReason?: string;
}

export async function answerGroundedQuery(
  ctx: AuthContext,
  params: { question: string; machineId?: string | null; customerId?: string | null }
): Promise<GroundedAssistantReply> {
  const supabase = await createServerSupabaseClient();
  const canViewCatalog =
    hasPermission(ctx.permissions, "catalog", "view") ||
    hasPermission(ctx.permissions, "service", "view");
  const canViewService = hasPermission(ctx.permissions, "service", "view");
  const canViewCrm = hasPermission(ctx.permissions, "crm", "view");

  const tokens = params.question
    .toLowerCase()
    .replace(/[^a-z0-9\-_\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 2)
    .slice(0, 6);

  const [kbRes, productsRes, machinesRes, ticketsRes, oppsRes] =
    await Promise.all([
      canViewCatalog
        ? supabase
            .from("kb_articles")
            .select(
              "id, article_code, title, article_type, brand, error_code, problem_category, summary, content_markdown, tags"
            )
            .eq("company_id", ctx.company.id)
            .is("deleted_at", null)
            .limit(40)
        : Promise.resolve({ data: [] }),
      canViewCatalog
        ? supabase
            .from("products")
            .select("id, sku, name, brand, model, product_type, description")
            .eq("company_id", ctx.company.id)
            .is("deleted_at", null)
            .limit(40)
        : Promise.resolve({ data: [] }),
      canViewCatalog || hasPermission(ctx.permissions, "customers", "view")
        ? supabase
            .from("machine_instances")
            .select(
              "id, machine_code, brand, model_name, serial_number, operational_status, notes"
            )
            .eq("company_id", ctx.company.id)
            .is("deleted_at", null)
            .limit(40)
        : Promise.resolve({ data: [] }),
      canViewService
        ? supabase
            .from("service_tickets")
            .select(
              "id, ticket_number, machine_id, machine_serial_snapshot, service_category_code, status_code, problem_description"
            )
            .eq("company_id", ctx.company.id)
            .is("deleted_at", null)
            .order("reported_at", { ascending: false })
            .limit(40)
        : Promise.resolve({ data: [] }),
      canViewCrm
        ? supabase
            .from("sales_opportunities")
            .select("id, stage_code, estimated_value")
            .eq("company_id", ctx.company.id)
            .is("deleted_at", null)
        : Promise.resolve({ data: [] }),
    ]);

  function scoreText(text: string): number {
    const lower = text.toLowerCase();
    let score = 0;
    for (const tok of tokens) {
      if (lower.includes(tok)) score += tok.length >= 4 ? 3 : 1;
    }
    return score;
  }

  const citations: GroundedCitation[] = [];
  const contextBlocks: string[] = [];

  const kbRows = (kbRes.data ?? []) as Array<{
    id: string;
    article_code: string;
    title: string;
    article_type: string;
    brand: string | null;
    error_code: string | null;
    problem_category: string | null;
    summary: string | null;
    content_markdown: string;
    tags: string[];
  }>;

  const scoredKb = kbRows
    .map((k) => ({
      row: k,
      score: scoreText(
        [
          k.title,
          k.error_code ?? "",
          k.brand ?? "",
          k.problem_category ?? "",
          k.summary ?? "",
          k.content_markdown,
          k.tags.join(" "),
        ].join(" ")
      ),
    }))
    .filter((x) => x.score > 0 || tokens.length === 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 4);

  for (const { row } of scoredKb) {
    citations.push({
      kind: "kb_article",
      code: row.article_code,
      title: row.title,
      href: `/knowledge/${row.id}`,
      snippet: (row.summary || row.content_markdown).slice(0, 180),
    });
    contextBlocks.push(
      `[KB ${row.article_code}] ${row.title} (Type: ${row.article_type}${
        row.error_code ? `, Error Code: ${row.error_code}` : ""
      }): ${row.summary ?? ""}\n${row.content_markdown.slice(0, 700)}`
    );
  }

  const machineRows = (machinesRes.data ?? []) as Array<{
    id: string;
    machine_code: string;
    brand: string;
    model_name: string;
    serial_number: string | null;
    operational_status: string;
    notes: string | null;
  }>;

  const matchedMachines = machineRows
    .filter((m) => {
      if (params.machineId && m.id === params.machineId) return true;
      return (
        scoreText(
          `${m.machine_code} ${m.brand} ${m.model_name} ${m.serial_number ?? ""}`
        ) > 0
      );
    })
    .slice(0, 3);

  for (const m of matchedMachines) {
    citations.push({
      kind: "machine",
      code: m.machine_code,
      title: `${m.brand} ${m.model_name}`,
      href: `/machines/${m.id}`,
      snippet: `Status: ${m.operational_status}${
        m.serial_number ? ` · SN ${m.serial_number}` : ""
      }`,
    });
    contextBlocks.push(
      `[MACHINE ${m.machine_code}] ${m.brand} ${m.model_name} (SN: ${
        m.serial_number ?? "N/A"
      }, Status: ${m.operational_status}). Notes: ${m.notes ?? "None"}`
    );
  }

  const ticketRows = (ticketsRes.data ?? []) as Array<{
    id: string;
    ticket_number: string;
    machine_id: string | null;
    machine_serial_snapshot: string | null;
    service_category_code: string;
    status_code: string;
    problem_description: string;
  }>;

  const matchedTickets = ticketRows
    .filter((t) => {
      if (params.machineId && t.machine_id === params.machineId) return true;
      return (
        scoreText(
          `${t.ticket_number} ${t.machine_serial_snapshot ?? ""} ${
            t.problem_description
          }`
        ) > 0
      );
    })
    .slice(0, 4);

  for (const t of matchedTickets) {
    citations.push({
      kind: "service_ticket",
      code: t.ticket_number,
      title: `${t.service_category_code} (${t.status_code})`,
      href: `/service/tickets?ticket=${t.id}`,
      snippet: t.problem_description.slice(0, 160),
    });
    contextBlocks.push(
      `[TICKET ${t.ticket_number}] Status: ${t.status_code}, Category: ${t.service_category_code}, Problem: ${t.problem_description}`
    );
  }

  const productRows = (productsRes.data ?? []) as Array<{
    id: string;
    sku: string;
    name: string;
    brand: string;
    model: string;
    product_type: string;
    description: string | null;
  }>;

  const matchedProducts = productRows
    .filter(
      (p) => scoreText(`${p.sku} ${p.name} ${p.brand} ${p.model}`) > 0
    )
    .slice(0, 3);

  for (const p of matchedProducts) {
    citations.push({
      kind: "product",
      code: p.sku,
      title: p.name,
      href: `/catalog/${p.id}`,
      snippet: `${p.brand} ${p.model} (${p.product_type})`,
    });
    contextBlocks.push(
      `[PRODUCT ${p.sku}] ${p.name} (${p.brand} ${p.model}) - ${
        p.description ?? ""
      }`
    );
  }

  // Live company pulse metrics if user asks a business question
  const openTicketsCount = ticketRows.filter(
    (t) => t.status_code !== "resolved" && t.status_code !== "closed"
  ).length;
  const activeOpps = (
    (oppsRes.data ?? []) as Array<{ stage_code: string; estimated_value: number }>
  ).filter((o) => o.stage_code !== "won" && o.stage_code !== "lost");
  const pipelineValue = activeOpps.reduce(
    (sum, o) => sum + Number(o.estimated_value ?? 0),
    0
  );

  const pulseSummary = `Live Company Snapshot: ${
    canViewService ? `${openTicketsCount} open service tickets` : "Service metrics restricted"
  }; ${
    canViewCrm
      ? `${activeOpps.length} active CRM opportunities totaling ${ctx.company.currency} ${pipelineValue.toLocaleString()}`
      : "CRM metrics restricted"
  }.`;

  let answer = "";
  let provider: GroundedAssistantReply["provider"] = "local-grounded";
  let fallbackReason: string | undefined;

  const apiKey = process.env.GEMINI_API_KEY;
  if (apiKey) {
    try {
      const client = new GoogleGenAI({ apiKey });
      const interaction = await client.interactions.create({
        model: "gemini-4-hydrogen",
        system_instruction:
          "You are the Company OS Technical & Business Assistant for an industrial printing machinery company (DTF, UV, Sublimation printers & consumables). Answer concisely using ONLY the grounded company documents, machine histories, tickets, and live metrics provided. Cite codes like [KB-0001], [TKT-2026-0001], [MCH-2026-0001] wherever applicable. If information is missing from the provided context, explicitly say so instead of guessing.",
        input: `Question: ${params.question}\n\n${pulseSummary}\n\nGrounded Company Context:\n${
          contextBlocks.length > 0
            ? contextBlocks.join("\n\n")
            : "No matching KB articles, machines, or tickets found."
        }`,
        store: false,
      });

      if (interaction.output_text) {
        answer = interaction.output_text;
        provider = "gemini-4-hydrogen";
      }
    } catch (err) {
      console.warn("[assistant] Gemini call failed, using grounded fallback:", err);
      fallbackReason =
        "Gemini model unavailable for this request; answered using local grounded company records.";
    }
  }

  if (!answer) {
    if (citations.length === 0) {
      answer = `${pulseSummary}\n\nNo direct Knowledge Base manuals, machine records, or past service tickets matched "${params.question}". Try searching by error code (e.g. ERR-014), machine model (DTF/UV), or ticket number, or publish an SOP in Knowledge Base so the assistant can reference it.`;
    } else {
      const kbHighlights = scoredKb
        .map(
          ({ row }) =>
            `• [${row.article_code}] ${row.title}${
              row.error_code ? ` (Error: ${row.error_code})` : ""
            }: ${(row.summary || row.content_markdown).slice(0, 220)}`
        )
        .join("\n");
      const ticketHighlights = matchedTickets
        .map(
          (t) =>
            `• [${t.ticket_number}] ${t.service_category_code} (${t.status_code}): ${t.problem_description.slice(0, 140)}`
        )
        .join("\n");
      answer = [
        `Grounded findings across ${citations.length} company record(s):`,
        kbHighlights ? `\nTechnical Knowledge & Manuals:\n${kbHighlights}` : "",
        ticketHighlights ? `\nRelated Service History:\n${ticketHighlights}` : "",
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
