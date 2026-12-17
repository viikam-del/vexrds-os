import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

export interface AmcCertificatePayload {
  companyName: string;
  companyContactLine: string;
  contractNumber: string;
  contractType: string;
  status: string;
  customerName: string;
  customerCode: string;
  machineCode: string;
  machineModel: string;
  machineBrand: string;
  serialNumber: string;
  startDate: string;
  endDate: string;
  pmFrequencyDays: number;
  visitsIncluded: number;
  visitsUsed: number;
  slaResponseHours: number;
  annualValueFormatted: string;
  notes: string;
}

function safeAscii(value: string | null | undefined, fallback = "-"): string {
  const raw = (value ?? "").trim();
  if (!raw) return fallback;
  return raw
    .replace(/₹/g, "INR ")
    .replace(/—|–/g, "-")
    .replace(/•|·/g, "|")
    .replace(/[^\x20-\x7E\n]/g, " ");
}

export async function buildAmcCertificatePdf(
  payload: AmcCertificatePayload
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([841.89, 595.28]); // A4 Landscape
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  const width = 841.89;
  const height = 595.28;

  // Outer Frame
  page.drawRectangle({
    x: 24,
    y: 24,
    width: width - 48,
    height: height - 48,
    borderColor: rgb(0.06, 0.09, 0.16),
    borderWidth: 2,
    color: rgb(0.99, 0.995, 1),
  });
  page.drawRectangle({
    x: 32,
    y: 32,
    width: width - 64,
    height: height - 64,
    borderColor: rgb(0.78, 0.84, 0.92),
    borderWidth: 0.75,
  });

  // Top Header Strip
  page.drawRectangle({
    x: 32,
    y: height - 118,
    width: width - 64,
    height: 86,
    color: rgb(0.06, 0.09, 0.16),
  });

  page.drawText(safeAscii(payload.companyName).slice(0, 48), {
    x: 56,
    y: height - 70,
    size: 18,
    font: bold,
    color: rgb(1, 1, 1),
  });
  page.drawText("ANNUAL MAINTENANCE & COVERAGE CERTIFICATE", {
    x: 56,
    y: height - 92,
    size: 10.5,
    font: bold,
    color: rgb(0.58, 0.77, 1),
  });
  page.drawText(safeAscii(payload.contractNumber), {
    x: width - 210,
    y: height - 72,
    size: 15,
    font: bold,
    color: rgb(1, 1, 1),
  });
  page.drawText(`Status: ${safeAscii(payload.status.toUpperCase())}`, {
    x: width - 210,
    y: height - 92,
    size: 9,
    font,
    color: rgb(0.82, 0.88, 0.96),
  });

  let y = height - 156;
  page.drawText(
    "This certificate confirms active preventive maintenance & technical service coverage for the industrial equipment listed below:",
    {
      x: 56,
      y,
      size: 10,
      font,
      color: rgb(0.28, 0.33, 0.41),
    }
  );

  y -= 28;
  page.drawText("COVERED CUSTOMER ACCOUNT", {
    x: 56,
    y,
    size: 8.5,
    font: bold,
    color: rgb(0.39, 0.45, 0.55),
  });
  page.drawText("COVERED PRINTING EQUIPMENT", {
    x: 440,
    y,
    size: 8.5,
    font: bold,
    color: rgb(0.39, 0.45, 0.55),
  });

  y -= 18;
  page.drawText(safeAscii(payload.customerName).slice(0, 44), {
    x: 56,
    y,
    size: 13,
    font: bold,
    color: rgb(0.06, 0.09, 0.16),
  });
  page.drawText(
    safeAscii(`${payload.machineBrand} ${payload.machineModel}`.trim()).slice(0, 42),
    {
      x: 440,
      y,
      size: 13,
      font: bold,
      color: rgb(0.06, 0.09, 0.16),
    }
  );

  y -= 16;
  page.drawText(`Customer Code: ${safeAscii(payload.customerCode)}`, {
    x: 56,
    y,
    size: 9.5,
    font,
    color: rgb(0.28, 0.33, 0.41),
  });
  page.drawText(
    `Machine ID: ${safeAscii(payload.machineCode)} | Serial: ${safeAscii(payload.serialNumber)}`,
    {
      x: 440,
      y,
      size: 9.5,
      font,
      color: rgb(0.28, 0.33, 0.41),
    }
  );

  y -= 42;
  // Coverage Box
  page.drawRectangle({
    x: 56,
    y: y - 84,
    width: width - 112,
    height: 100,
    color: rgb(0.95, 0.97, 0.99),
    borderColor: rgb(0.84, 0.88, 0.93),
    borderWidth: 1,
  });

  const cols = [
    {
      label: "CONTRACT PLAN",
      value: safeAscii(payload.contractType.replace(/_/g, " ").toUpperCase()),
      x: 74,
    },
    {
      label: "COVERAGE PERIOD",
      value: `${safeAscii(payload.startDate)} to ${safeAscii(payload.endDate)}`,
      x: 265,
    },
    {
      label: "PREVENTIVE VISITS",
      value: `${payload.visitsIncluded} Included (${payload.pmFrequencyDays}d cycle)`,
      x: 475,
    },
    {
      label: "RESPONSE SLA",
      value: `${payload.slaResponseHours} Hours`,
      x: 685,
    },
  ];

  for (const col of cols) {
    page.drawText(col.label, {
      x: col.x,
      y: y - 6,
      size: 8,
      font: bold,
      color: rgb(0.39, 0.45, 0.55),
    });
    page.drawText(col.value.slice(0, 28), {
      x: col.x,
      y: y - 24,
      size: 10,
      font: bold,
      color: rgb(0.06, 0.09, 0.16),
    });
  }

  page.drawText("CONTRACT VALUE", {
    x: 74,
    y: y - 50,
    size: 8,
    font: bold,
    color: rgb(0.39, 0.45, 0.55),
  });
  page.drawText(safeAscii(payload.annualValueFormatted), {
    x: 74,
    y: y - 66,
    size: 10.5,
    font: bold,
    color: rgb(0.08, 0.36, 0.72),
  });

  page.drawText("SCOPE / EXCLUSIONS", {
    x: 265,
    y: y - 50,
    size: 8,
    font: bold,
    color: rgb(0.39, 0.45, 0.55),
  });
  page.drawText(
    safeAscii(payload.notes || "Covers scheduled preventive maintenance and priority breakdown dispatch.").slice(0, 82),
    {
      x: 265,
      y: y - 66,
      size: 9,
      font,
      color: rgb(0.24, 0.29, 0.36),
    }
  );

  // Footer / Signatory
  page.drawLine({
    start: { x: 56, y: 92 },
    end: { x: 250, y: 92 },
    thickness: 0.75,
    color: rgb(0.7, 0.75, 0.82),
  });
  page.drawText("Authorized Service Manager", {
    x: 56,
    y: 78,
    size: 8.5,
    font: bold,
    color: rgb(0.28, 0.33, 0.41),
  });

  page.drawText(safeAscii(payload.companyContactLine), {
    x: 440,
    y: 78,
    size: 8.5,
    font,
    color: rgb(0.39, 0.45, 0.55),
  });

  return doc.save();
}
