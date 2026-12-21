import { GoogleGenAI } from "@google/genai";
import { z } from "zod";

export const extractedLeadDraftSchema = z.object({
  leadName: z.string().default(""),
  businessName: z.string().default(""),
  contactPerson: z.string().default(""),
  phone: z.string().default(""),
  email: z.string().default(""),
  city: z.string().default(""),
  address: z.string().default(""),
  productInterest: z.string().default(""),
  notes: z.string().default(""),
});

export type ExtractedLeadDraft = z.infer<typeof extractedLeadDraftSchema>;

export const extractedVoiceCrmSchema = z.object({
  interactionType: z
    .enum(["call", "meeting", "visit", "demo", "discussion", "note"])
    .default("call"),
  summary: z.string().default(""),
  details: z.string().default(""),
  followUpTitle: z.string().default(""),
  priority: z.enum(["low", "medium", "high", "urgent"]).default("medium"),
  dueDays: z.number().int().min(0).max(90).default(2),
});

export type ExtractedVoiceCrm = z.infer<typeof extractedVoiceCrmSchema>;

export function parseBusinessCardText(rawText: string): ExtractedLeadDraft {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const emailMatch = rawText.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  const phoneMatch = rawText.match(/(?:\+?\d[\d\s()-]{7,16}\d)/);
  const websiteMatch = rawText.match(/(?:https?:\/\/|www\.)\S+/i);

  const nonContactLines = lines.filter(
    (l) =>
      (!emailMatch || !l.includes(emailMatch[0])) &&
      (!phoneMatch || !l.includes(phoneMatch[0])) &&
      (!websiteMatch || !l.includes(websiteMatch[0]))
  );

  const companyLine =
    nonContactLines.find((l) =>
      /\b(pvt|ltd|llp|inc|corp|enterprises|prints|graphics|textiles|sign|packaging|industries|studio|solutions)\b/i.test(
        l
      )
    ) ??
    nonContactLines[1] ??
    nonContactLines[0] ??
    "";

  const contactLine =
    nonContactLines.find((l) => l !== companyLine) ?? nonContactLines[0] ?? "";

  const cityMatch = rawText.match(
    /\b(Mumbai|Delhi|New Delhi|Bengaluru|Bangalore|Chennai|Hyderabad|Pune|Ahmedabad|Surat|Jaipur|Kolkata|Noida|Gurugram|Coimbatore|Ludhiana|Tirupur)\b/i
  );

  const productMatch = rawText.match(
    /\b(DTF|UV|Sublimation|Hybrid|Ink|Consumables|Printer|Plotter|Cutter)\b/i
  );

  const businessName = companyLine.slice(0, 140);
  const contactPerson = contactLine.slice(0, 120);

  return {
    leadName:
      businessName && contactPerson && businessName !== contactPerson
        ? `${businessName} (${contactPerson})`
        : businessName || contactPerson || "Business Card Enquiry",
    businessName,
    contactPerson,
    phone: phoneMatch ? phoneMatch[0].replace(/\s+/g, " ").trim() : "",
    email: emailMatch ? emailMatch[0].trim() : "",
    city: cityMatch ? cityMatch[0] : "",
    address: lines.slice(-2).join(", ").slice(0, 240),
    productInterest: productMatch ? `${productMatch[0]} Printing Machinery` : "",
    notes: rawText.trim().slice(0, 1000),
  };
}

export function parseVoiceCrmNote(transcript: string): ExtractedVoiceCrm {
  const clean = transcript.trim();
  const lower = clean.toLowerCase();

  let interactionType: ExtractedVoiceCrm["interactionType"] = "call";
  if (/\bdemo|demonstration|sample print\b/.test(lower)) {
    interactionType = "demo";
  } else if (/\bvisit|visited|factory|plant|onsite\b/.test(lower)) {
    interactionType = "visit";
  } else if (/\bmeeting|met with|discussed\b/.test(lower)) {
    interactionType = "meeting";
  } else if (/\bconsultation|technical\b/.test(lower)) {
    interactionType = "discussion";
  }

  let priority: ExtractedVoiceCrm["priority"] = "medium";
  if (/\burgent|asap|immediately|today|broken down\b/.test(lower)) {
    priority = "urgent";
  } else if (/\bhigh priority|hot lead|ready to buy|quote soon|tomorrow\b/.test(lower)) {
    priority = "high";
  }

  let dueDays = 2;
  if (/\btoday\b/.test(lower)) dueDays = 0;
  else if (/\btomorrow\b/.test(lower)) dueDays = 1;
  else if (/\bnext week\b/.test(lower)) dueDays = 7;
  else if (/\burgent|immediately|asap\b/.test(lower)) dueDays = 0;

  const sentences = clean
    .split(/[.!?]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const firstSentence = sentences[0] ?? clean.slice(0, 140);

  const followUpSentence =
    sentences.find((s) =>
      /\b(send|share|schedule|follow up|quote|demo|visit|call back|confirm)\b/i.test(
        s
      )
    ) ?? `Follow up on: ${firstSentence.slice(0, 80)}`;

  return {
    interactionType,
    summary: firstSentence.slice(0, 180),
    details: clean,
    followUpTitle: followUpSentence.slice(0, 140),
    priority,
    dueDays,
  };
}

function tryExtractJson(raw: string): unknown {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  return JSON.parse(candidate);
}

export async function extractBusinessCardData(params: {
  rawText: string;
  imageBase64?: string;
  mimeType?: string;
}): Promise<{ draft: ExtractedLeadDraft; provider: string; fallbackReason?: string }> {
  const apiKey = process.env.GEMINI_API_KEY;
  let fallbackReason: string | undefined;
  if (apiKey) {
    try {
      const client = new GoogleGenAI({ apiKey });
      const content: Array<
        | { type: "text"; text: string }
        | { type: "image"; data: string; mime_type: string }
      > = [
        {
          type: "text",
          text:
            "Extract business card contact fields for an industrial printing machinery CRM lead. Return strictly JSON matching keys: leadName, businessName, contactPerson, phone, email, city, address, productInterest, notes.\n" +
            (params.rawText ? `Card Text:\n${params.rawText}` : ""),
        },
      ];

      if (params.imageBase64 && params.mimeType) {
        const base64Body = params.imageBase64.includes(",")
          ? params.imageBase64.split(",")[1]
          : params.imageBase64;
        content.push({
          type: "image",
          data: base64Body,
          mime_type: params.mimeType,
        });
      }

      const interaction = await client.interactions.create({
        model: "gemini-4-hydrogen",
        system_instruction:
          "Return only valid JSON with double quotes. Leave unknown strings empty.",
        input: content,
        store: false,
      });

      if (interaction.output_text) {
        const parsed = extractedLeadDraftSchema.parse(
          tryExtractJson(interaction.output_text)
        );
        return { draft: parsed, provider: "gemini-4-hydrogen" };
      }
    } catch (err) {
      console.warn("[extractBusinessCardData] Gemini fallback:", err);
      fallbackReason = "Gemini extraction unavailable; used local card parser.";
    }
  }

  return {
    draft: parseBusinessCardText(params.rawText),
    provider: "local-parser",
    ...(fallbackReason ? { fallbackReason } : {}),
  };
}

export async function extractVoiceCrmData(params: {
  transcript: string;
}): Promise<{ extracted: ExtractedVoiceCrm; provider: string; fallbackReason?: string }> {
  const apiKey = process.env.GEMINI_API_KEY;
  let fallbackReason: string | undefined;
  if (apiKey) {
    try {
      const client = new GoogleGenAI({ apiKey });
      const interaction = await client.interactions.create({
        model: "gemini-4-hydrogen",
        system_instruction:
          "Extract a structured CRM interaction and next follow-up from dictated notes. Return strictly JSON matching keys: interactionType (one of call, meeting, visit, demo, discussion, note), summary, details, followUpTitle, priority (low, medium, high, urgent), dueDays (integer 0-90).",
        input: params.transcript,
        store: false,
      });

      if (interaction.output_text) {
        const parsed = extractedVoiceCrmSchema.parse(
          tryExtractJson(interaction.output_text)
        );
        return { extracted: parsed, provider: "gemini-4-hydrogen" };
      }
    } catch (err) {
      console.warn("[extractVoiceCrmData] Gemini fallback:", err);
      fallbackReason = "Gemini extraction unavailable; used local transcript parser.";
    }
  }

  return {
    extracted: parseVoiceCrmNote(params.transcript),
    provider: "local-parser",
    ...(fallbackReason ? { fallbackReason } : {}),
  };
}
