import { describe, expect, it } from "vitest";
import {
  parseBusinessCardText,
  parseVoiceCrmNote,
} from "@/modules/intelligence/extraction";

describe("Phase 7 Business Card & Voice-to-CRM extractors", () => {
  it("parses contact details, company, city, and product interest from business card text", () => {
    const draft = parseBusinessCardText(
      "Rohan Mehta\nDirector, Spectrum Apparel Prints Pvt Ltd\n+91 98201 44510\nrohan@spectrumprints.in\nTirupur\nDTF 60cm Printer enquiry"
    );
    expect(draft.businessName).toContain("Spectrum Apparel Prints");
    expect(draft.contactPerson).toBe("Rohan Mehta");
    expect(draft.email).toBe("rohan@spectrumprints.in");
    expect(draft.phone).toContain("98201");
    expect(draft.city).toBe("Tirupur");
    expect(draft.productInterest).toContain("DTF");
  });

  it("structures dictated CRM note into interaction type, priority, dueDays, and follow-up", () => {
    const res = parseVoiceCrmNote(
      "Visited customer plant and scheduled a live product demo tomorrow. Urgent quote needed for UV printer."
    );
    expect(res.interactionType).toBe("demo");
    expect(res.priority).toBe("urgent");
    expect(res.dueDays).toBe(1);
    expect(res.followUpTitle.length).toBeGreaterThan(5);
  });
});
