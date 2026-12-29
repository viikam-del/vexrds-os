import { describe, expect, it } from "vitest";
import {
  buildMachineExportCsv,
  buildMachineExportJson,
  buildMachineExportPdf,
  buildMachineExportXlsx,
  resolveSelectedMachineFields,
} from "@/modules/catalog/machine-reports";
import type { MachineListItem } from "@/modules/catalog/service";

const SAMPLE_MACHINE: MachineListItem = {
  id: "11111111-1111-4111-8111-111111111111",
  company_id: "22222222-2222-4222-8222-222222222222",
  machine_code: "MCH-2026-0001",
  customer_id: "33333333-3333-4333-8333-333333333333",
  customer_location_id: null,
  product_id: "44444444-4444-4444-8444-444444444444",
  brand: "VEXRDS",
  model_name: "TX-600 Pro DTF",
  serial_number: "SN-DTF-2026-99",
  purchase_date: "2026-12-01",
  installation_date: "2026-12-10",
  warranty_start_date: "2026-12-10",
  warranty_end_date: "2027-12-09",
  installation_engineer_id: "55555555-5555-4555-8555-555555555555",
  operational_status: "active",
  notes: "Installed with voltage stabilizer ₹ 50,000 unit",
  created_at: "2026-12-10T09:00:00Z",
  updated_at: "2026-12-10T09:00:00Z",
  deleted_at: null,
  customer: {
    id: "33333333-3333-4333-8333-333333333333",
    business_name: "ColorMax Prints Pvt Ltd",
    customer_code: "CUST-2026-0001",
    primary_phone: "+91 9820144510",
  },
  location: {
    id: "66666666-6666-4666-8666-666666666666",
    location_name: "Andheri Unit 2",
    city: "Mumbai",
    address_line1: "Plot 14 MIDC",
    state: "MH",
  },
  product: {
    id: "44444444-4444-4444-8444-444444444444",
    name: "VEXRDS Pro 60cm DTF Printer",
    sku: "VEX-DTF-600",
  },
  installation_engineer: {
    id: "55555555-5555-4555-8555-555555555555",
    full_name: "Amit Deshmukh",
  },
  installation_summary: {
    installationTicketId: "77777777-7777-4777-8777-777777777777",
    installationTicketNumber: "SRV-2026-0011",
    installationTicketStatus: "resolved",
    installationVisitId: "88888888-8888-4888-8888-888888888888",
    installationVisitStatus: "completed",
    installationCompletedAt: "2026-12-10T15:30:00Z",
    installationReportId: "99999999-9999-4999-8999-999999999999",
    installationReportNumber: "RPT-2026-0011",
    installationReportGeneratedAt: "2026-12-10T15:45:00Z",
    installationFindings: "Nozzle check 100%, earthing 0.8V",
    installationWorkPerformed: "Commissioned printer, calibrated white ink circulation",
    installationRecommendations: "Flush capping station weekly",
    customerAcknowledgedBy: "Rohan Mehta",
    customerConfirmed: true,
    customerRating: 5,
    totalTickets: 1,
    openTickets: 0,
    attachmentsCount: 2,
  },
};

describe("Machine installation reports & custom exports", () => {
  it("resolves custom fields cleanly and ignores unknown or duplicate keys", () => {
    const fields = resolveSelectedMachineFields([
      "machine_code",
      "serial_number",
      "machine_code",
      "nonexistent_field",
      "installation_report_number",
    ]);
    expect(fields.map((f) => f.key)).toEqual([
      "machine_code",
      "serial_number",
      "installation_report_number",
    ]);
  });

  it("builds CSV, JSON, valid XLSX ZIP archive, and WinAnsi-safe PDF bytes with selected columns only", async () => {
    const fields = resolveSelectedMachineFields([
      "machine_code",
      "customer_name",
      "installation_report_number",
      "customer_acknowledged_by",
      "notes",
    ]);

    const csv = buildMachineExportCsv([SAMPLE_MACHINE], fields);
    expect(csv).toContain('"Machine ID","Customer Name","Installation Report #"');
    expect(csv).toContain('"MCH-2026-0001","ColorMax Prints Pvt Ltd","RPT-2026-0011","Rohan Mehta"');
    expect(csv).not.toContain("Andheri Unit 2");

    const parsedJson = JSON.parse(buildMachineExportJson([SAMPLE_MACHINE], fields));
    expect(parsedJson.count).toBe(1);
    expect(parsedJson.records[0]).toEqual({
      machine_code: "MCH-2026-0001",
      customer_name: "ColorMax Prints Pvt Ltd",
      installation_report_number: "RPT-2026-0011",
      customer_acknowledged_by: "Rohan Mehta",
      notes: "Installed with voltage stabilizer ₹ 50,000 unit",
    });

    const xlsx = buildMachineExportXlsx([SAMPLE_MACHINE], fields);
    // ZIP local file header magic bytes PK\x03\x04
    expect(xlsx[0]).toBe(0x50);
    expect(xlsx[1]).toBe(0x4b);
    expect(xlsx[2]).toBe(0x03);
    expect(xlsx[3]).toBe(0x04);
    expect(xlsx.length).toBeGreaterThan(400);

    const pdfBytes = await buildMachineExportPdf(
      [SAMPLE_MACHINE],
      fields,
      "VEXRDS Imaging Pvt Ltd"
    );
    expect(Buffer.from(pdfBytes).subarray(0, 5).toString("ascii")).toBe("%PDF-");
  });
});
