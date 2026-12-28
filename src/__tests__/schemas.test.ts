import { describe, expect, it } from "vitest";
import {
  createCustomerSchema,
  customerContactSchema,
} from "@/modules/customers/schemas";
import { inviteEmployeeSchema } from "@/modules/admin/schemas";
import {
  createCalendarEventSchema,
  respondEventInviteSchema,
} from "@/modules/calendar/schemas";
import { createTaskSchema } from "@/modules/tasks/schemas";
import {
  createLeadSchema,
  opportunitySchema,
} from "@/modules/crm/schemas";
import {
  addVisitPartSchema,
  createTicketSchema,
  dispatchVisitSchema,
  updateVisitFieldSchema,
} from "@/modules/service/schemas";
import {
  createKbArticleSchema,
  createKbShareLinkSchema,
  createMachineSchema,
  createProductSchema,
  linkCompatibilitySchema,
} from "@/modules/catalog/schemas";
import {
  createApprovalRequestSchema,
  decideApprovalSchema,
} from "@/modules/approvals/schemas";
import {
  askAssistantSchema,
  extractBusinessCardSchema,
  extractVoiceCrmSchema,
  toggleAutomationRuleSchema,
} from "@/modules/intelligence/schemas";

describe("Phase 1 & Phase 2 validation schemas", () => {
  it("validates customer creation payload", () => {
    const valid = createCustomerSchema.safeParse({
      businessName: "Prism Textiles",
      category: "apparel_garment",
      primaryEmail: "accounts@prism.in",
    });
    expect(valid.success).toBe(true);

    const invalid = createCustomerSchema.safeParse({
      businessName: "A",
      category: "",
    });
    expect(invalid.success).toBe(false);
  });

  it("requires at least one phone number on customer contact", () => {
    const res = customerContactSchema.safeParse({
      customerId: "11111111-1111-4111-8111-111111111111",
      fullName: "Rajesh Verma",
      phones: [],
      emails: [],
    });
    expect(res.success).toBe(false);
  });

  it("requires at least one role when inviting an employee", () => {
    const res = inviteEmployeeSchema.safeParse({
      fullName: "Amit Patel",
      email: "amit@company.com",
      designation: "Field Engineer",
      roleIds: [],
    });
    expect(res.success).toBe(false);
  });

  it("rejects calendar events where end time is before start time", () => {
    const res = createCalendarEventSchema.safeParse({
      title: "Product Demo",
      categoryCode: "product_demo",
      startAt: "2026-12-14T12:00:00.000Z",
      endAt: "2026-12-14T11:00:00.000Z",
      primaryEmployeeId: "11111111-1111-4111-8111-111111111111",
    });
    expect(res.success).toBe(false);
  });

  it("requires suggested times when responding with suggested_reschedule", () => {
    const invalid = respondEventInviteSchema.safeParse({
      eventId: "11111111-1111-4111-8111-111111111111",
      inviteStatus: "suggested_reschedule",
    });
    expect(invalid.success).toBe(false);

    const valid = respondEventInviteSchema.safeParse({
      eventId: "11111111-1111-4111-8111-111111111111",
      inviteStatus: "accepted",
    });
    expect(valid.success).toBe(true);
  });

  it("validates universal task creation payload", () => {
    const res = createTaskSchema.safeParse({
      title: "Verify power supply at site",
      ownerId: "11111111-1111-4111-8111-111111111111",
      entityType: "customer",
      entityId: "22222222-2222-4222-8222-222222222222",
    });
    expect(res.success).toBe(true);
  });

  it("allows lightweight lead creation with minimal required fields", () => {
    const res = createLeadSchema.safeParse({
      leadName: "Walk-in Sublimation Enquiry",
      sourceCode: "customer_visit",
      assignedTo: "11111111-1111-4111-8111-111111111111",
    });
    expect(res.success).toBe(true);
  });

  it("enforces next action or documented reason on active opportunities and lost reason when lost", () => {
    const missingAction = opportunitySchema.safeParse({
      title: "UV Flatbed Deal",
      stageCode: "negotiation",
      ownerId: "11111111-1111-4111-8111-111111111111",
    });
    expect(missingAction.success).toBe(false);

    const missingLostReason = opportunitySchema.safeParse({
      title: "UV Flatbed Deal",
      stageCode: "lost",
      ownerId: "11111111-1111-4111-8111-111111111111",
    });
    expect(missingLostReason.success).toBe(false);

    const validActive = opportunitySchema.safeParse({
      title: "UV Flatbed Deal",
      stageCode: "product_demo",
      ownerId: "11111111-1111-4111-8111-111111111111",
      nextAction: "Conduct live sample print demo",
    });
    expect(validActive.success).toBe(true);
  });

  it("validates Phase 4 service tickets, dispatch scheduling, field progress, and parts", () => {
    const validTicket = createTicketSchema.safeParse({
      customerId: "11111111-1111-4111-8111-111111111111",
      serviceCategoryCode: "breakdown",
      priority: "urgent",
      problemDescription: "Printhead carriage stalling during bidirectional pass",
    });
    expect(validTicket.success).toBe(true);

    const badDispatch = dispatchVisitSchema.safeParse({
      ticketId: "11111111-1111-4111-8111-111111111111",
      leadEngineerId: "22222222-2222-4222-8222-222222222222",
      scheduledStartAt: "2026-12-13T11:00:00+05:30",
      scheduledEndAt: "2026-12-13T10:00:00+05:30",
    });
    expect(badDispatch.success).toBe(false);

    const goodDispatch = dispatchVisitSchema.safeParse({
      ticketId: "11111111-1111-4111-8111-111111111111",
      leadEngineerId: "22222222-2222-4222-8222-222222222222",
      scheduledStartAt: "2026-12-13T10:00:00+05:30",
      scheduledEndAt: "2026-12-13T12:00:00+05:30",
    });
    expect(goodDispatch.success).toBe(true);

    const fieldUpdate = updateVisitFieldSchema.safeParse({
      visitId: "33333333-3333-4333-8333-333333333333",
      visitStatus: "completed",
      diagnosis: "Encoder strip contaminated with ink mist",
      workPerformed: "Cleaned encoder strip and calibrated carriage tension",
      clientSyncId: "44444444-4444-4444-8444-444444444444",
    });
    expect(fieldUpdate.success).toBe(true);

    const zeroQtyPart = addVisitPartSchema.safeParse({
      visitId: "33333333-3333-4333-8333-333333333333",
      partName: "DTF Damper Set",
      quantity: 0,
    });
    expect(zeroQtyPart.success).toBe(false);
  });

  it("validates Phase 5 product catalog, compatibility links, machines, and KB schemas", () => {
    const prod = createProductSchema.safeParse({
      sku: "VEX-DTF-600",
      name: "VEXRDS Pro 60cm DTF Printer",
      brand: "VEXRDS",
      model: "TX-600",
      productType: "machine",
      categoryCode: "dtf_printers",
      specifications: { Printheads: "Dual i3200" },
    });
    expect(prod.success).toBe(true);

    const selfCompat = linkCompatibilitySchema.safeParse({
      machineProductId: "11111111-1111-4111-8111-111111111111",
      compatibleProductId: "11111111-1111-4111-8111-111111111111",
      compatibilityType: "consumable",
    });
    expect(selfCompat.success).toBe(false);

    const machine = createMachineSchema.safeParse({
      customerId: "11111111-1111-4111-8111-111111111111",
      modelName: "TX-600 DTF",
      serialNumber: "SN-2026-0042",
    });
    expect(machine.success).toBe(true);

    const badVideoKb = createKbArticleSchema.safeParse({
      title: "Carriage alignment SOP",
      videoUrl: "ftp://invalid.local/video",
    });
    expect(badVideoKb.success).toBe(false);

    const goodKb = createKbArticleSchema.safeParse({
      title: "Epson i3200 Flush SOP",
      articleType: "sop",
      errorCode: "ERR-014",
      tags: ["dtf", "printhead"],
    });
    expect(goodKb.success).toBe(true);
  });

  it("validates Phase 6 approval workflow schemas", () => {
    const req = createApprovalRequestSchema.safeParse({
      requestType: "conflict_override",
      entityType: "calendar_event",
      entityId: "11111111-1111-4111-8111-111111111111",
      reason: "Urgent customer machine installation requires double-booking",
    });
    expect(req.success).toBe(true);

    const decision = decideApprovalSchema.safeParse({
      id: "22222222-2222-4222-8222-222222222222",
      decision: "approved",
      decisionNote: "Approved by Head Engineer",
    });
    expect(decision.success).toBe(true);
  });

  it("validates Phase 7 assistant, card extraction, voice CRM, and automation schemas", () => {
    expect(
      askAssistantSchema.safeParse({ question: "ERR-014 white ink" }).success
    ).toBe(true);
    expect(extractBusinessCardSchema.safeParse({ rawText: "ab" }).success).toBe(
      false
    );
    expect(
      extractBusinessCardSchema.safeParse({
        rawText: "Rohan · ColorMax Prints · +91 9820144510",
      }).success
    ).toBe(true);
    expect(
      extractVoiceCrmSchema.safeParse({
        transcript: "Called plant head for urgent DTF quotation tomorrow",
      }).success
    ).toBe(true);
    expect(
      toggleAutomationRuleSchema.safeParse({
        id: "11111111-1111-4111-8111-111111111111",
        isActive: false,
      }).success
    ).toBe(true);
  });

  it("validates KB Google Drive media links and public WhatsApp share link schemas", () => {
    const validMedia = createKbArticleSchema.safeParse({
      title: "DTF Pro 60cm Brochure Pack",
      articleType: "brochure",
      mediaLinks: [
        {
          label: "Drive Brochure PDF",
          url: "https://drive.google.com/file/d/abc123/view",
          kind: "google_drive",
        },
      ],
    });
    expect(validMedia.success).toBe(true);

    const invalidLink = createKbArticleSchema.safeParse({
      title: "DTF Brochure",
      mediaLinks: [{ label: "Bad", url: "ftp://bad.local/file", kind: "other" }],
    });
    expect(invalidLink.success).toBe(false);

    expect(
      createKbShareLinkSchema.safeParse({
        articleId: "11111111-1111-4111-8111-111111111111",
        expiresInDays: 30,
      }).success
    ).toBe(true);
  });
});
