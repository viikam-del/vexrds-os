import { GoogleGenAI } from "@google/genai";

export const GEMINI_ACTIVE_MODEL = "gemini-3.5-flash-lite";
const DEFAULT_GEMINI_TIMEOUT_MS = 12_000;

export type GeminiInputPart =
  | { type: "text"; text: string }
  | { type: "image"; data: string; mime_type: string };

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`Gemini request timed out after ${timeoutMs}ms`));
    }, timeoutMs);
  });
  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Calls Google Gemini (`gemini-3.5-flash-lite`) via the Interactions API with a
 * strict timeout guard and automatic fallback to `models.generateContent`.
 */
export async function callGeminiText(params: {
  systemInstruction: string;
  input: string | GeminiInputPart[];
  temperature?: number;
  timeoutMs?: number;
}): Promise<{ text: string; model: string }> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured.");
  }

  const timeoutMs = params.timeoutMs ?? DEFAULT_GEMINI_TIMEOUT_MS;
  const client = new GoogleGenAI({ apiKey });

  try {
    const interaction = await withTimeout(
      client.interactions.create({
        model: GEMINI_ACTIVE_MODEL,
        system_instruction: params.systemInstruction,
        input: params.input,
        store: false,
      }),
      timeoutMs
    );
    if (interaction.output_text) {
      return { text: interaction.output_text, model: GEMINI_ACTIVE_MODEL };
    }
  } catch (interactionsErr) {
    const contents =
      typeof params.input === "string"
        ? params.input
        : params.input.map((part) =>
            part.type === "text"
              ? { text: part.text }
              : {
                  inlineData: {
                    data: part.data,
                    mimeType: part.mime_type,
                  },
                }
          );

    const response = await withTimeout(
      client.models.generateContent({
        model: GEMINI_ACTIVE_MODEL,
        contents,
        config: {
          systemInstruction: params.systemInstruction,
          ...(params.temperature !== undefined
            ? { temperature: params.temperature }
            : {}),
        },
      }),
      timeoutMs
    );

    if (response.text) {
      return { text: response.text, model: GEMINI_ACTIVE_MODEL };
    }
    throw interactionsErr;
  }

  throw new Error("Gemini returned an empty response.");
}
