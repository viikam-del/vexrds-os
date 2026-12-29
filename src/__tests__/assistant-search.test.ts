import { describe, expect, it } from "vitest";
import {
  scoreTextMatch,
  tokenizeSearchQuery,
} from "@/modules/intelligence/assistant";
import { askAssistantSchema } from "@/modules/intelligence/schemas";

describe("Grounded Knowledge & Resolved Issues Chatbot helpers", () => {
  it("tokenizes questions by dropping filler words and keeping error codes/models", () => {
    const tokens = tokenizeSearchQuery(
      "How do I fix ERR-014 white ink dropout on DTF TX-600?"
    );
    expect(tokens).toContain("err-014");
    expect(tokens).toContain("white");
    expect(tokens).toContain("ink");
    expect(tokens).toContain("dropout");
    expect(tokens).toContain("dtf");
    expect(tokens).toContain("tx-600");
    expect(tokens).not.toContain("how");
    expect(tokens).not.toContain("fix");
  });

  it("ranks records matching resolved work_performed and error codes higher", () => {
    const tokens = tokenizeSearchQuery("white ink damper dropout err-014");
    const strongHit = scoreTextMatch(
      "ERR-014 White Ink Capping Flush. Diagnosis: clogged damper. Resolution: replaced i3200 damper set.",
      tokens
    );
    const weakHit = scoreTextMatch("UV printer flat table calibration", tokens);
    expect(strongHit).toBeGreaterThan(weakHit);
    expect(weakHit).toBe(0);
  });

  it("validates multi-turn chat history payload on askAssistantSchema", () => {
    const parsed = askAssistantSchema.safeParse({
      question: "What parts were replaced?",
      history: [
        { role: "user", text: "How did we fix DTF ink dropout last month?" },
        { role: "assistant", text: "Ticket SRV-2026-0004 replaced the damper set." },
      ],
    });
    expect(parsed.success).toBe(true);
  });
});
