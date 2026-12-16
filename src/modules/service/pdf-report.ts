import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

export interface ServiceReportPdfPayload {
  companyName: string;
  companyContactLine?: string;
  reportNumber: string;
  ticketNumber: string;
  visitNumber: number;
  generatedAt: string;
  customerName: string;
  customerLocation: string;
  contactPerson: string;
  machineLabel: string;
  serialNumber: string;
  serviceCategory: string;
  engineerName: string;
  engineerDesignation: string;
  scheduledAt: string;
  arrivalAt: string;
  serviceStartAt: string;
  serviceEndAt: string;
  reportedProblem: string;
  diagnosis: string;
  technicalFindings: string;
  workPerformed: string;
  partsUsed: Array<{ partName: string; partNumber: string; quantity: number }>;
  resolutionStatus: string;
  recommendations: string;
  customerAcknowledgedBy: string;
  customerFeedback: string;
  customerSignatureDataUrl?: string;
}

function wrapText(text: string, maxChars = 88): string[] {
  const clean = (text || "—").replace(/\r/g, "");
  const lines: string[] = [];
  for (const rawLine of clean.split("\n")) {
    const words = rawLine.trim().split(/\s+/);
    let current = "";
    for (const w of words) {
      if ((current + " " + w).trim().length > maxChars) {
        if (current) lines.push(current);
        current = w;
      } else {
        current = (current + " " + w).trim();
      }
    }
    if (current) lines.push(current);
  }
  return lines.length > 0 ? lines : ["—"];
}

export async function buildServiceReportPdf(
  payload: ServiceReportPdfPayload
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  let page = doc.addPage([595.28, 841.89]); // A4
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  const margin = 44;
  const pageWidth = 595.28;
  let y = 795;

  const ensureSpace = (needed = 60) => {
    if (y - needed < 50) {
      page = doc.addPage([595.28, 841.89]);
      y = 795;
    }
  };

  const drawHeading = (title: string) => {
    ensureSpace(40);
    page.drawRectangle({
      x: margin,
      y: y - 4,
      width: pageWidth - margin * 2,
      height: 18,
      color: rgb(0.95, 0.96, 0.98),
    });
    page.drawText(title.toUpperCase(), {
      x: margin + 6,
      y: y + 1,
      size: 8.5,
      font: bold,
      color: rgb(0.06, 0.09, 0.16),
    });
    y -= 22;
  };

  const drawKeyValue = (label: string, value: string, xOffset = 0) => {
    page.drawText(label, {
      x: margin + xOffset,
      y,
      size: 8,
      font: bold,
      color: rgb(0.39, 0.45, 0.55),
    });
    page.drawText((value || "—").slice(0, 48), {
      x: margin + xOffset,
      y: y - 12,
      size: 9.5,
      font,
      color: rgb(0.06, 0.09, 0.16),
    });
  };

  const drawBlock = (label: string, body: string) => {
    const lines = wrapText(body, 92);
    ensureSpace(lines.length * 13 + 28);
    page.drawText(label, {
      x: margin,
      y,
      size: 8.5,
      font: bold,
      color: rgb(0.28, 0.33, 0.41),
    });
    y -= 13;
    for (const line of lines) {
      ensureSpace(18);
      page.drawText(line, {
        x: margin,
        y,
        size: 9.5,
        font,
        color: rgb(0.06, 0.09, 0.16),
      });
      y -= 13;
    }
    y -= 6;
  };

  // Header Banner
  page.drawText(payload.companyName, {
    x: margin,
    y,
    size: 16,
    font: bold,
    color: rgb(0.06, 0.09, 0.16),
  });
  page.drawText("FIELD SERVICE REPORT", {
    x: pageWidth - margin - 140,
    y: y + 2,
    size: 11,
    font: bold,
    color: rgb(0.15, 0.39, 0.92),
  });
  if (payload.companyContactLine) {
    y -= 14;
    page.drawText(payload.companyContactLine, {
      x: margin,
      y,
      size: 8.5,
      font,
      color: rgb(0.39, 0.45, 0.55),
    });
  }
  y -= 16;
  page.drawText(
    `Report: ${payload.reportNumber}   |   Ticket: ${payload.ticketNumber}   |   Visit #${payload.visitNumber}`,
    {
      x: margin,
      y,
      size: 9,
      font,
      color: rgb(0.39, 0.45, 0.55),
    }
  );
  y -= 12;
  page.drawLine({
    start: { x: margin, y },
    end: { x: pageWidth - margin, y },
    thickness: 1,
    color: rgb(0.88, 0.91, 0.94),
  });
  y -= 20;

  // Customer & Machine Grid
  drawHeading("Customer & Machine Details");
  drawKeyValue("Customer", payload.customerName, 0);
  drawKeyValue("Contact Person", payload.contactPerson, 260);
  y -= 28;
  drawKeyValue("Site Location", payload.customerLocation, 0);
  drawKeyValue("Service Category", payload.serviceCategory, 260);
  y -= 28;
  drawKeyValue("Machine / Model", payload.machineLabel, 0);
  drawKeyValue("Serial Number", payload.serialNumber, 260);
  y -= 28;

  // Engineer & Timestamps
  drawHeading("Execution & Timestamps");
  drawKeyValue(
    "Assigned Engineer",
    `${payload.engineerName} (${payload.engineerDesignation})`,
    0
  );
  drawKeyValue("Resolution Status", payload.resolutionStatus, 260);
  y -= 28;
  drawKeyValue("Scheduled", payload.scheduledAt, 0);
  drawKeyValue("Actual Arrival", payload.arrivalAt, 260);
  y -= 28;
  drawKeyValue("Service Start", payload.serviceStartAt, 0);
  drawKeyValue("Service End", payload.serviceEndAt, 260);
  y -= 28;

  // Technical Findings & Work
  drawHeading("Technical Report");
  drawBlock("Reported Problem", payload.reportedProblem);
  drawBlock("Diagnosis", payload.diagnosis);
  drawBlock("Technical Findings", payload.technicalFindings);
  drawBlock("Work Performed", payload.workPerformed);

  // Parts Used
  drawHeading("Spare Parts & Consumables Used");
  if (payload.partsUsed.length === 0) {
    page.drawText("No replacement parts logged for this visit.", {
      x: margin,
      y,
      size: 9,
      font,
      color: rgb(0.39, 0.45, 0.55),
    });
    y -= 20;
  } else {
    for (const part of payload.partsUsed) {
      ensureSpace(18);
      page.drawText(
        `• ${part.partName}${part.partNumber ? ` (${part.partNumber})` : ""} — Qty: ${part.quantity}`,
        {
          x: margin + 4,
          y,
          size: 9.5,
          font,
          color: rgb(0.06, 0.09, 0.16),
        }
      );
      y -= 15;
    }
    y -= 6;
  }

  // Recommendations & Acknowledgement
  drawHeading("Recommendations & Customer Sign-Off");
  drawBlock("Engineer Recommendations", payload.recommendations);
  drawKeyValue(
    "Customer Acknowledged By",
    payload.customerAcknowledgedBy || "Pending acknowledgement",
    0
  );
  drawKeyValue("Generated At", payload.generatedAt, 260);
  y -= 28;
  if (payload.customerSignatureDataUrl?.startsWith("data:image/png;base64,")) {
    try {
      const base64 = payload.customerSignatureDataUrl.replace(
        /^data:image\/png;base64,/,
        ""
      );
      const pngBytes = Buffer.from(base64, "base64");
      const pngImage = await doc.embedPng(pngBytes);
      ensureSpace(84);
      const sigWidth = 170;
      const sigHeight = 56;
      page.drawText("CUSTOMER SIGNATURE", {
        x: margin,
        y,
        size: 7.5,
        font: bold,
        color: rgb(0.45, 0.5, 0.58),
      });
      y -= 6;
      page.drawRectangle({
        x: margin,
        y: y - sigHeight,
        width: sigWidth,
        height: sigHeight,
        borderColor: rgb(0.82, 0.86, 0.91),
        borderWidth: 0.75,
        color: rgb(0.99, 0.995, 1),
      });
      page.drawImage(pngImage, {
        x: margin + 6,
        y: y - sigHeight + 4,
        width: sigWidth - 12,
        height: sigHeight - 8,
      });
      y -= sigHeight + 14;
    } catch {
      // Ignore malformed PNG payload so PDF generation never fails
    }
  }
  if (payload.customerFeedback) {
    drawBlock("Customer Feedback", payload.customerFeedback);
  }

  return doc.save();
}
