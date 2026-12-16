import { describe, expect, it } from "vitest";
import {
  computeNextPmDate,
  createAmcContractSchema,
  deriveAmcDisplayStatus,
} from "@/modules/amc/schemas";
import { expandRecurrenceSeries } from "@/modules/calendar/recurrence";
import { assessMachineWarranty } from "@/modules/service/warranty";
import { buildServiceReportPdf } from "@/modules/service/pdf-report";

describe("AMC contracts logic & schemas", () => {
  it("computes next preventive maintenance due date cleanly", () => {
    expect(computeNextPmDate("2026-01-01", 90)).toBe("2026-04-01");
  });

  it("derives active, expiring_soon, expired, and cancelled states accurately", () => {
    expect(deriveAmcDisplayStatus("2027-06-01", "active", "2026-12-14")).toBe(
      "active"
    );
    expect(deriveAmcDisplayStatus("2026-12-30", "active", "2026-12-14")).toBe(
      "expiring_soon"
    );
    expect(deriveAmcDisplayStatus("2026-12-01", "active", "2026-12-14")).toBe(
      "expired"
    );
    expect(
      deriveAmcDisplayStatus("2027-06-01", "cancelled", "2026-12-14")
    ).toBe("cancelled");
  });

  it("rejects contracts whose endDate is not after startDate", () => {
    const parsed = createAmcContractSchema.safeParse({
      customerId: "11111111-1111-4111-8111-111111111111",
      machineId: "22222222-2222-4222-8222-222222222222",
      contractType: "comprehensive",
      startDate: "2026-12-14",
      endDate: "2026-12-14",
      pmFrequencyDays: 90,
      visitsIncluded: 4,
      slaResponseHours: 24,
      annualValue: 45000,
    });
    expect(parsed.success).toBe(false);
  });
});

describe("Calendar recurrence expansion", () => {
  it("expands weekly and monthly events with preserved duration", () => {
    const weekly = expandRecurrenceSeries({
      startAt: "2026-12-14T10:00:00.000Z",
      endAt: "2026-12-14T11:30:00.000Z",
      recurrenceRule: "weekly",
      recurrenceCount: 3,
    });
    expect(weekly).toHaveLength(3);
    expect(weekly[1].startAt).toBe("2026-12-21T10:00:00.000Z");
    expect(weekly[2].endAt).toBe("2026-12-28T11:30:00.000Z");

    const monthly = expandRecurrenceSeries({
      startAt: "2026-12-14T10:00:00.000Z",
      endAt: "2026-12-14T11:00:00.000Z",
      recurrenceRule: "monthly",
      recurrenceCount: 20,
    });
    expect(monthly).toHaveLength(12);
  });
});

describe("Service ticket warranty assessment & PDF branding", () => {
  it("evaluates warranty windows consistently", () => {
    expect(assessMachineWarranty("2027-05-01", "2026-12-14").state).toBe(
      "under_warranty"
    );
    expect(assessMachineWarranty("2026-12-25", "2026-12-14").state).toBe(
      "expiring_soon"
    );
    expect(assessMachineWarranty("2026-12-01", "2026-12-14").state).toBe(
      "expired"
    );
    expect(assessMachineWarranty(null, "2026-12-14").state).toBe("none");
  });

  it("embeds company contact banner and 1x1 PNG customer signature cleanly", async () => {
    const tinyPng =
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
    const pdfBytes = await buildServiceReportPdf({
      companyName: "Vexrds Print Tech Pvt Ltd",
      companyContactLine: "support@vexrds.com  |  +91-9876543210",
      reportNumber: "SR-2026-0001",
      ticketNumber: "TKT-2026-0001",
      visitNumber: 1,
      generatedAt: "14/12/2026",
      customerName: "Apex Graphics",
      customerLocation: "Okhla Phase II, New Delhi",
      contactPerson: "Rajesh Verma",
      machineLabel: "Roland TrueVIS VG3-640",
      serialNumber: "SN-9901",
      serviceCategory: "breakdown",
      engineerName: "Arjun Mehta",
      engineerDesignation: "Senior Service Engineer",
      scheduledAt: "14/12/2026 10:00",
      arrivalAt: "14/12/2026 10:15",
      serviceStartAt: "14/12/2026 10:20",
      serviceEndAt: "14/12/2026 11:45",
      reportedProblem: "Damper ink starvation on cyan channel.",
      diagnosis: "Air leak in cyan damper O-ring.",
      technicalFindings: "Vacuum test failed before replacement.",
      workPerformed: "Replaced damper assembly and ran medium clean.",
      partsUsed: [
        { partName: "Epson I3200 Ink Damper", partNumber: "SP-DMP-01", quantity: 1 },
      ],
      resolutionStatus: "Resolved",
      recommendations: "Inspect capping station monthly.",
      customerAcknowledgedBy: "Rajesh Verma",
      customerFeedback: "Print nozzle check 100% clear.",
      customerSignatureDataUrl: tinyPng,
    });
    expect(pdfBytes.byteLength).toBeGreaterThan(1000);
  });
});
