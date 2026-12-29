import { z } from "zod";

export const chatTurnSchema = z.object({
  role: z.enum(["user", "assistant"]),
  text: z.string().trim().min(1).max(2000),
});

export const askAssistantSchema = z.object({
  question: z.string().trim().min(2, "Enter a question or error code").max(2000),
  machineId: z.string().uuid().nullable().optional(),
  customerId: z.string().uuid().nullable().optional(),
  history: z.array(chatTurnSchema).max(12).optional().default([]),
});

export const extractBusinessCardSchema = z.object({
  rawText: z.string().trim().max(5000).optional().default(""),
  imageBase64: z.string().max(6_000_000).optional().default(""),
  mimeType: z
    .enum(["image/jpeg", "image/png", "image/webp", "image/gif", ""])
    .optional()
    .default(""),
}).refine(
  (d) => d.rawText.trim().length >= 5 || d.imageBase64.length > 20,
  {
    message: "Provide business card text or upload a business card image.",
    path: ["rawText"],
  }
);

export const extractVoiceCrmSchema = z.object({
  transcript: z
    .string()
    .trim()
    .min(8, "Dictate or paste meeting/call notes")
    .max(6000),
  customerId: z.string().uuid().nullable().optional(),
  leadId: z.string().uuid().nullable().optional(),
});

export const toggleAutomationRuleSchema = z.object({
  id: z.string().uuid(),
  isActive: z.boolean(),
});
