import { describe, expect, it } from "vitest";
import { encodeCode39, normalizeCode39Input } from "@/lib/barcode";
import {
  setEmployeePermissionOverrideSchema,
  updateOwnProfileSchema,
} from "@/modules/admin/schemas";
import { buildAmcCertificatePdf } from "@/modules/amc/certificate-pdf";
import { buildSalesQuotePdf } from "@/modules/crm/quote-pdf";
import {
  calculateQuoteTotals,
  createSalesQuoteSchema,
} from "@/modules/crm/schemas";

describe("CRM Sales Quotations & PDF Generation", () => {
  it("computes discounted line totals, GST tax, and grand total accurately", () => {
    const res = calculateQuoteTotals(
      [
        { quantity: 1, unitPrice: 450000, discountPct: 10 }, // 405,000
        { quantity: 4, unitPrice: 2500, discountPct: 0 }, // 10,000
      ],
      18
    );

    expect(res.lineTotals).toEqual([405000, 10000]);
    expect(res.subtotal).toBe(415000);
    expect(res.taxAmount).toBe(74700);
    expect(res.totalAmount).toBe(489700);
  });

  it("rejects quotations without line items", () => {
    const parsed = createSalesQuoteSchema.safeParse({
      opportunityId: "11111111-1111-4111-8111-111111111111",
      title: "Empty quote",
      items: [],
    });
    expect(parsed.success).toBe(false);
  });

  it("renders valid PDF bytes with WinAnsi-safe sanitization for quotes", async () => {
    const bytes = await buildSalesQuotePdf({
      quote: {
        id: "11111111-1111-4111-8111-111111111111",
        company_id: "22222222-2222-4222-8222-222222222222",
        quote_number: "QT-2026-0001",
        opportunity_id: "33333333-3333-4333-8333-333333333333",
        customer_id: "44444444-4444-4444-8444-444444444444",
        title: "DTF Pro Line — Proforma ₹ Quote",
        status: "sent",
        valid_until: "2027-01-31",
        currency: "INR",
        tax_rate: 18,
        subtotal: 405000,
        tax_amount: 72900,
        total_amount: 477900,
        terms_notes: "50% advance • Balance before dispatch",
        sent_at: null,
        accepted_at: null,
        created_by: null,
        updated_by: null,
        created_at: "2026-12-17T10:00:00Z",
        updated_at: "2026-12-17T10:00:00Z",
        deleted_at: null,
      },
      items: [
        {
          id: "55555555-5555-4555-8555-555555555555",
          company_id: "22222222-2222-4222-8222-222222222222",
          quote_id: "11111111-1111-4111-8111-111111111111",
          product_id: null,
          item_name: "VEXRDS 60cm DTF Printer",
          sku_snapshot: "VEX-DTF-600",
          description: "Dual i3200-A1 printhead • Powder shaker included",
          quantity: 1,
          unit_price: 450000,
          discount_pct: 10,
          line_total: 405000,
          sort_order: 0,
        },
      ],
      company: {
        name: "VEXRDS Print Tech",
        contact_email: "sales@vexrds.com",
        contact_phone: "+91 98200 11111",
        currency: "INR",
      },
      customer: {
        business_name: "Apex Digital Prints Pvt Ltd",
        customer_code: "CUS-2026-0001",
        billing_address: "MIDC Industrial Area, Mumbai",
        primary_phone: "+91 98201 22222",
        primary_email: "accounts@apexprints.in",
      },
      opportunity: {
        opportunity_code: "OPP-2026-0001",
        title: "Apex DTF Line",
      },
      creatorName: "Vishal Kumar",
    });

    const header = new TextDecoder().decode(bytes.slice(0, 5));
    expect(header).toBe("%PDF-");
    expect(bytes.length).toBeGreaterThan(1000);
  });
});

describe("Machine Asset Code 39 Barcode & AMC Certificate PDF", () => {
  it("normalizes machine serials cleanly for Code 39 encoding", () => {
    expect(normalizeCode39Input("mch_2026/0001")).toBe("MCH-2026/0001");
    const encoded = encodeCode39("MCH-2026-0001");
    expect(encoded.normalized).toBe("MCH-2026-0001");
    expect(encoded.bars.length).toBeGreaterThan(30);
    expect(encoded.totalWidth).toBeGreaterThan(100);
  });

  it("renders valid AMC certificate PDF bytes", async () => {
    const bytes = await buildAmcCertificatePdf({
      companyName: "VEXRDS Print Tech",
      companyContactLine: "+91 98200 11111 | support@vexrds.com",
      contractNumber: "AMC-2026-0001",
      contractType: "comprehensive",
      status: "active",
      customerName: "Apex Digital Prints",
      customerCode: "CUS-2026-0001",
      machineCode: "MCH-2026-0001",
      machineBrand: "VEXRDS",
      machineModel: "Pro 60cm DTF",
      serialNumber: "SN-88421",
      startDate: "2026-12-01",
      endDate: "2027-11-30",
      pmFrequencyDays: 90,
      visitsIncluded: 4,
      visitsUsed: 1,
      slaResponseHours: 24,
      annualValueFormatted: "INR 48,000.00/yr",
      notes: "Includes quarterly printhead calibration.",
    });

    const header = new TextDecoder().decode(bytes.slice(0, 5));
    expect(header).toBe("%PDF-");
    expect(bytes.length).toBeGreaterThan(1000);
  });
});

describe("Admin Permission Overrides & Self-Service Profile Schemas", () => {
  it("validates allow/deny/inherit permission overrides", () => {
    const ok = setEmployeePermissionOverrideSchema.safeParse({
      employeeId: "11111111-1111-4111-8111-111111111111",
      permissionId: "22222222-2222-4222-8222-222222222222",
      effect: "allow",
    });
    expect(ok.success).toBe(true);

    const bad = setEmployeePermissionOverrideSchema.safeParse({
      employeeId: "not-uuid",
      permissionId: "22222222-2222-4222-8222-222222222222",
      effect: "admin",
    });
    expect(bad.success).toBe(false);
  });

  it("validates own profile name & phone updates", () => {
    expect(
      updateOwnProfileSchema.safeParse({
        fullName: "Rohan Mehta",
        phone: "+91 98201 44510",
      }).success
    ).toBe(true);
    expect(
      updateOwnProfileSchema.safeParse({
        fullName: "A",
      }).success
    ).toBe(false);
  });
});
