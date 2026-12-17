import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import type { SalesQuotePdfDetail } from "./quotes-service";

function safePdfText(value: string | null | undefined, fallback = "-"): string {
  const raw = (value ?? "").trim();
  if (!raw) return fallback;
  return raw
    .replace(/₹/g, "INR ")
    .replace(/—|–/g, "-")
    .replace(/•|·/g, "|")
    .replace(/[^\x20-\x7E\n]/g, " ");
}

function wrapText(text: string, maxChars = 84): string[] {
  const clean = safePdfText(text, "-").replace(/\r/g, "");
  const lines: string[] = [];
  for (const rawLine of clean.split("\n")) {
    const words = rawLine.trim().split(/\s+/);
    let current = "";
    for (const word of words) {
      if ((current + " " + word).trim().length > maxChars) {
        if (current) lines.push(current);
        current = word;
      } else {
        current = (current + " " + word).trim();
      }
    }
    if (current) lines.push(current);
  }
  return lines.length > 0 ? lines : ["-"];
}

function formatAmount(currency: string, value: number): string {
  return `${currency} ${Number(value || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export async function buildSalesQuotePdf(
  detail: SalesQuotePdfDetail
): Promise<Uint8Array> {
  const { quote, items, company, customer, opportunity, creatorName } = detail;

  const doc = await PDFDocument.create();
  let page = doc.addPage([595.28, 841.89]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  const margin = 44;
  const pageWidth = 595.28;
  const contentWidth = pageWidth - margin * 2;
  let y = 795;

  const ensureSpace = (needed = 60) => {
    if (y - needed < 54) {
      page = doc.addPage([595.28, 841.89]);
      y = 795;
    }
  };

  // Header Banner
  page.drawRectangle({
    x: 0,
    y: 742,
    width: pageWidth,
    height: 100,
    color: rgb(0.06, 0.09, 0.16),
  });
  page.drawText(safePdfText(company.name).slice(0, 48), {
    x: margin,
    y: 806,
    size: 16,
    font: bold,
    color: rgb(1, 1, 1),
  });
  page.drawText("PROFORMA QUOTATION", {
    x: margin,
    y: 785,
    size: 10,
    font: bold,
    color: rgb(0.58, 0.77, 1),
  });
  const contactLine = [company.contact_phone, company.contact_email]
    .filter(Boolean)
    .join(" | ");
  if (contactLine) {
    page.drawText(safePdfText(contactLine).slice(0, 80), {
      x: margin,
      y: 763,
      size: 8.5,
      font,
      color: rgb(0.8, 0.84, 0.9),
    });
  }

  page.drawText(safePdfText(quote.quote_number), {
    x: pageWidth - margin - 140,
    y: 804,
    size: 13,
    font: bold,
    color: rgb(1, 1, 1),
  });
  page.drawText(`Status: ${safePdfText(quote.status.toUpperCase())}`, {
    x: pageWidth - margin - 140,
    y: 786,
    size: 8.5,
    font,
    color: rgb(0.82, 0.88, 0.95),
  });
  page.drawText(
    `Date: ${safePdfText(quote.created_at.slice(0, 10))}`,
    {
      x: pageWidth - margin - 140,
      y: 771,
      size: 8.5,
      font,
      color: rgb(0.82, 0.88, 0.95),
    }
  );
  if (quote.valid_until) {
    page.drawText(`Valid Until: ${safePdfText(quote.valid_until)}`, {
      x: pageWidth - margin - 140,
      y: 756,
      size: 8.5,
      font,
      color: rgb(0.82, 0.88, 0.95),
    });
  }

  y = 716;

  // Customer & Quote Metadata
  page.drawText("BILL TO", {
    x: margin,
    y,
    size: 8,
    font: bold,
    color: rgb(0.39, 0.45, 0.55),
  });
  page.drawText("QUOTATION SUBJECT", {
    x: margin + 275,
    y,
    size: 8,
    font: bold,
    color: rgb(0.39, 0.45, 0.55),
  });
  y -= 14;

  const custName = customer
    ? `${customer.business_name} (${customer.customer_code})`
    : "Prospective Account";
  page.drawText(safePdfText(custName).slice(0, 44), {
    x: margin,
    y,
    size: 10,
    font: bold,
    color: rgb(0.06, 0.09, 0.16),
  });
  page.drawText(safePdfText(quote.title).slice(0, 44), {
    x: margin + 275,
    y,
    size: 10,
    font: bold,
    color: rgb(0.06, 0.09, 0.16),
  });
  y -= 14;

  const customerSub = [
    customer?.billing_address,
    customer?.primary_phone,
    customer?.primary_email,
  ]
    .filter(Boolean)
    .join(" | ");
  const leftLines = wrapText(customerSub || "-", 44).slice(0, 3);
  const rightLines = [
    opportunity
      ? `Opportunity: ${opportunity.opportunity_code}`
      : "Direct Proposal",
    `Prepared By: ${creatorName}`,
    `Currency: ${quote.currency}`,
  ];

  const metaRows = Math.max(leftLines.length, rightLines.length);
  for (let i = 0; i < metaRows; i++) {
    if (leftLines[i]) {
      page.drawText(leftLines[i], {
        x: margin,
        y,
        size: 8.5,
        font,
        color: rgb(0.28, 0.33, 0.41),
      });
    }
    if (rightLines[i]) {
      page.drawText(safePdfText(rightLines[i]), {
        x: margin + 275,
        y,
        size: 8.5,
        font,
        color: rgb(0.28, 0.33, 0.41),
      });
    }
    y -= 13;
  }

  y -= 14;

  // Table Header
  const drawTableHeader = () => {
    page.drawRectangle({
      x: margin,
      y: y - 5,
      width: contentWidth,
      height: 20,
      color: rgb(0.94, 0.96, 0.98),
    });
    page.drawText("#", { x: margin + 6, y: y + 1, size: 8, font: bold, color: rgb(0.15, 0.2, 0.28) });
    page.drawText("ITEM & SPECIFICATION", { x: margin + 26, y: y + 1, size: 8, font: bold, color: rgb(0.15, 0.2, 0.28) });
    page.drawText("QTY", { x: margin + 275, y: y + 1, size: 8, font: bold, color: rgb(0.15, 0.2, 0.28) });
    page.drawText("RATE", { x: margin + 325, y: y + 1, size: 8, font: bold, color: rgb(0.15, 0.2, 0.28) });
    page.drawText("DISC", { x: margin + 400, y: y + 1, size: 8, font: bold, color: rgb(0.15, 0.2, 0.28) });
    page.drawText("AMOUNT", { x: margin + 440, y: y + 1, size: 8, font: bold, color: rgb(0.15, 0.2, 0.28) });
    y -= 20;
  };

  drawTableHeader();

  items.forEach((item, index) => {
    const descLines = item.description ? wrapText(item.description, 44).slice(0, 2) : [];
    const needed = 18 + descLines.length * 11 + 8;
    if (y - needed < 80) {
      page = doc.addPage([595.28, 841.89]);
      y = 795;
      drawTableHeader();
    }

    const title = item.sku_snapshot
      ? `${item.item_name} (${item.sku_snapshot})`
      : item.item_name;

    page.drawText(String(index + 1), {
      x: margin + 6,
      y,
      size: 9,
      font,
      color: rgb(0.28, 0.33, 0.41),
    });
    page.drawText(safePdfText(title).slice(0, 42), {
      x: margin + 26,
      y,
      size: 9,
      font: bold,
      color: rgb(0.06, 0.09, 0.16),
    });
    page.drawText(String(item.quantity), {
      x: margin + 275,
      y,
      size: 9,
      font,
      color: rgb(0.06, 0.09, 0.16),
    });
    page.drawText(
      Number(item.unit_price).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
      {
        x: margin + 325,
        y,
        size: 9,
        font,
        color: rgb(0.06, 0.09, 0.16),
      }
    );
    page.drawText(`${Number(item.discount_pct || 0)}%`, {
      x: margin + 400,
      y,
      size: 9,
      font,
      color: rgb(0.28, 0.33, 0.41),
    });
    page.drawText(
      Number(item.line_total).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
      {
        x: margin + 440,
        y,
        size: 9,
        font: bold,
        color: rgb(0.06, 0.09, 0.16),
      }
    );

    y -= 13;
    for (const d of descLines) {
      page.drawText(d, {
        x: margin + 26,
        y,
        size: 8,
        font,
        color: rgb(0.39, 0.45, 0.55),
      });
      y -= 11;
    }

    page.drawLine({
      start: { x: margin, y: y + 2 },
      end: { x: pageWidth - margin, y: y + 2 },
      thickness: 0.5,
      color: rgb(0.9, 0.92, 0.94),
    });
    y -= 10;
  });

  // Totals Summary Box
  ensureSpace(120);
  y -= 6;
  const boxX = margin + 290;
  const boxW = contentWidth - 290;
  page.drawRectangle({
    x: boxX,
    y: y - 58,
    width: boxW,
    height: 70,
    color: rgb(0.97, 0.98, 0.99),
    borderColor: rgb(0.86, 0.89, 0.93),
    borderWidth: 0.75,
  });

  page.drawText("Subtotal", { x: boxX + 10, y: y - 6, size: 9, font, color: rgb(0.28, 0.33, 0.41) });
  page.drawText(formatAmount(quote.currency, quote.subtotal), {
    x: boxX + 95,
    y: y - 6,
    size: 9,
    font: bold,
    color: rgb(0.06, 0.09, 0.16),
  });

  page.drawText(`Tax (${quote.tax_rate}%)`, { x: boxX + 10, y: y - 24, size: 9, font, color: rgb(0.28, 0.33, 0.41) });
  page.drawText(formatAmount(quote.currency, quote.tax_amount), {
    x: boxX + 95,
    y: y - 24,
    size: 9,
    font: bold,
    color: rgb(0.06, 0.09, 0.16),
  });

  page.drawText("Grand Total", { x: boxX + 10, y: y - 46, size: 10.5, font: bold, color: rgb(0.06, 0.09, 0.16) });
  page.drawText(formatAmount(quote.currency, quote.total_amount), {
    x: boxX + 95,
    y: y - 46,
    size: 10.5,
    font: bold,
    color: rgb(0.08, 0.36, 0.72),
  });

  y -= 82;

  if (quote.terms_notes) {
    const termsLines = wrapText(quote.terms_notes, 88);
    ensureSpace(termsLines.length * 13 + 30);
    page.drawText("TERMS & CONDITIONS", {
      x: margin,
      y,
      size: 8.5,
      font: bold,
      color: rgb(0.39, 0.45, 0.55),
    });
    y -= 14;
    for (const line of termsLines) {
      page.drawText(line, {
        x: margin,
        y,
        size: 8.5,
        font,
        color: rgb(0.24, 0.29, 0.36),
      });
      y -= 12;
    }
  }

  page.drawText(
    `Generated by Company OS | ${safePdfText(company.name)}`,
    {
      x: margin,
      y: 26,
      size: 7.5,
      font,
      color: rgb(0.55, 0.6, 0.68),
    }
  );

  return doc.save();
}
