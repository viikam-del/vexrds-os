import { describe, expect, it } from "vitest";
import { convertLeadSchema } from "@/modules/crm/schemas";

describe("fluid lead lifecycle schemas", () => {
  it("allows moving a lead into pipeline without creating a customer", () => {
    const parsed = convertLeadSchema.parse({
      leadId: "11111111-1111-4111-8111-111111111111",
      opportunityTitle: "ColorCraft — DTF 60cm Enquiry",
      stageCode: "interested",
      estimatedValue: 450000,
      ownerId: "22222222-2222-4222-8222-222222222222",
      nextAction: "Schedule live machine demo",
    });

    expect(parsed.createCustomerNow).toBe(false);
    expect(parsed.existingCustomerId).toBeUndefined();
    expect(parsed.customerBusinessName).toBe("");
  });
});
