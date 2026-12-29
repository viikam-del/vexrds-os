import zlib from "node:zlib";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { getWarrantyStatus } from "./schemas";
import {
  DEFAULT_MACHINE_REPORT_FIELDS,
  MACHINE_REPORT_FIELDS,
  type MachineReportFieldDefinition,
} from "./machine-report-fields";
import type { MachineListItem } from "./service";

const FIELD_MAP = new Map<string, MachineReportFieldDefinition>(
  MACHINE_REPORT_FIELDS.map((f) => [f.key, f])
);

export function resolveSelectedMachineFields(
  rawFields?: string[] | null
): MachineReportFieldDefinition[] {
  const keys =
    rawFields && rawFields.length > 0 ? rawFields : DEFAULT_MACHINE_REPORT_FIELDS;
  const seen = new Set<string>();
  const resolved: MachineReportFieldDefinition[] = [];
  for (const key of keys) {
    const def = FIELD_MAP.get(key);
    if (def && !seen.has(def.key)) {
      seen.add(def.key);
      resolved.push(def);
    }
  }
  if (resolved.length === 0) {
    return MACHINE_REPORT_FIELDS.filter((f) =>
      DEFAULT_MACHINE_REPORT_FIELDS.includes(f.key)
    );
  }
  return resolved;
}

function formatIsoDateShort(iso: string | null | undefined): string {
  if (!iso) return "";
  return iso.slice(0, 10);
}

export function getMachineFieldValue(
  machine: MachineListItem,
  key: string,
  now: Date = new Date()
): string {
  const inst = machine.installation_summary;
  switch (key) {
    case "machine_code":
      return machine.machine_code;
    case "brand":
      return machine.brand || "";
    case "model_name":
      return machine.model_name || "";
    case "product_sku":
      return machine.product?.sku ?? "";
    case "serial_number":
      return machine.serial_number ?? "";
    case "operational_status":
      return machine.operational_status.replace(/_/g, " ");
    case "customer_code":
      return machine.customer?.customer_code ?? "";
    case "customer_name":
      return machine.customer?.business_name ?? "";
    case "customer_phone":
      return machine.customer?.primary_phone ?? "";
    case "site_name":
      return machine.location?.location_name ?? "";
    case "site_city":
      return machine.location?.city ?? "";
    case "site_address":
      return [machine.location?.address_line1, machine.location?.city, machine.location?.state]
        .filter(Boolean)
        .join(", ");
    case "purchase_date":
      return machine.purchase_date ?? "";
    case "installation_date":
      return machine.installation_date ?? "";
    case "installation_engineer":
      return machine.installation_engineer?.full_name ?? "";
    case "installation_ticket_number":
      return inst?.installationTicketNumber ?? "";
    case "installation_visit_status":
      return inst?.installationVisitStatus
        ? inst.installationVisitStatus.replace(/_/g, " ")
        : "";
    case "installation_completed_at":
      return formatIsoDateShort(inst?.installationCompletedAt);
    case "installation_report_number":
      return inst?.installationReportNumber ?? "";
    case "installation_findings":
      return inst?.installationFindings ?? "";
    case "installation_work_performed":
      return inst?.installationWorkPerformed ?? "";
    case "installation_recommendations":
      return inst?.installationRecommendations ?? "";
    case "customer_acknowledged_by":
      return inst?.customerAcknowledgedBy ?? "";
    case "customer_confirmed":
      return inst?.installationVisitId
        ? inst.customerConfirmed
          ? "Yes"
          : "Pending"
        : "";
    case "customer_rating":
      return inst?.customerRating ? `${inst.customerRating}/5` : "";
    case "attachments_count":
      return String(inst?.attachmentsCount ?? 0);
    case "warranty_start_date":
      return machine.warranty_start_date ?? "";
    case "warranty_end_date":
      return machine.warranty_end_date ?? "";
    case "warranty_status": {
      const w = getWarrantyStatus(machine.warranty_end_date, now);
      if (w.status === "active") return `Valid (${w.daysRemaining}d left)`;
      if (w.status === "expiring_soon") return `Expiring (${w.daysRemaining}d)`;
      if (w.status === "expired") return "Expired";
      return "Not Recorded";
    }
    case "total_tickets":
      return String(inst?.totalTickets ?? 0);
    case "open_tickets":
      return String(inst?.openTickets ?? 0);
    case "notes":
      return machine.notes ?? "";
    default:
      return "";
  }
}

function escapeCsvCell(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

export function buildMachineExportCsv(
  machines: MachineListItem[],
  fields: MachineReportFieldDefinition[]
): string {
  const header = fields.map((f) => escapeCsvCell(f.label)).join(",");
  const rows = machines.map((m) =>
    fields.map((f) => escapeCsvCell(getMachineFieldValue(m, f.key))).join(",")
  );
  // Prepend UTF-8 BOM so Microsoft Excel preserves characters cleanly
  return `\uFEFF${[header, ...rows].join("\r\n")}`;
}

export function buildMachineExportJson(
  machines: MachineListItem[],
  fields: MachineReportFieldDefinition[]
): string {
  const records = machines.map((m) => {
    const out: Record<string, string> = {};
    for (const f of fields) {
      out[f.key] = getMachineFieldValue(m, f.key);
    }
    return out;
  });
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      count: records.length,
      fields: fields.map((f) => ({ key: f.key, label: f.label })),
      records,
    },
    null,
    2
  );
}

// =============================================================================
// Pure-Node OOXML (.xlsx) ZIP Generator (Zero Third-Party Dependencies)
// =============================================================================

function escapeXml(value: string): string {
  return value
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function columnLetters(indexZeroBased: number): string {
  let n = indexZeroBased + 1;
  let letters = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function buildZipArchive(entries: Array<{ name: string; data: Buffer }>): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, "utf8");
    const crc = crc32(entry.data);
    const compressed = zlib.deflateRawSync(entry.data);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0); // local file header signature
    localHeader.writeUInt16LE(20, 4); // version needed
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 flag
    localHeader.writeUInt16LE(8, 8); // deflate
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(entry.data.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, compressed);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8);
    centralHeader.writeUInt16LE(8, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(entry.data.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compressed.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralBuf, eocd]);
}

export function buildMachineExportXlsx(
  machines: MachineListItem[],
  fields: MachineReportFieldDefinition[]
): Buffer {
  const allRows: string[][] = [
    fields.map((f) => f.label),
    ...machines.map((m) => fields.map((f) => getMachineFieldValue(m, f.key))),
  ];

  const colWidths = fields.map((f, colIdx) => {
    let maxLen = f.label.length;
    for (let r = 1; r < allRows.length; r += 1) {
      maxLen = Math.max(maxLen, (allRows[r][colIdx] ?? "").length);
    }
    return Math.min(48, Math.max(12, maxLen + 3));
  });

  const colsXml = colWidths
    .map(
      (w, idx) =>
        `<col min="${idx + 1}" max="${idx + 1}" width="${w}" customWidth="1"/>`
    )
    .join("");

  const rowsXml = allRows
    .map((cells, rowIdx) => {
      const rowNum = rowIdx + 1;
      const styleAttr = rowIdx === 0 ? ` s="1"` : "";
      const cellsXml = cells
        .map((val, colIdx) => {
          const ref = `${columnLetters(colIdx)}${rowNum}`;
          return `<c r="${ref}" t="inlineStr"${styleAttr}><is><t xml:space="preserve">${escapeXml(
            val
          )}</t></is></c>`;
        })
        .join("");
      return `<row r="${rowNum}">${cellsXml}</row>`;
    })
    .join("");

  const worksheetXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>` +
    `<cols>${colsXml}</cols>` +
    `<sheetData>${rowsXml}</sheetData>` +
    `</worksheet>`;

  const stylesXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<fonts count="2">` +
    `<font><sz val="11"/><name val="Calibri"/></font>` +
    `<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>` +
    `</fonts>` +
    `<fills count="3">` +
    `<fill><patternFill patternType="none"/></fill>` +
    `<fill><patternFill patternType="gray125"/></fill>` +
    `<fill><patternFill patternType="solid"><fgColor rgb="FF1E293B"/></patternFill></fill>` +
    `</fills>` +
    `<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>` +
    `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
    `<cellXfs count="2">` +
    `<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>` +
    `<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>` +
    `</cellXfs>` +
    `</styleSheet>`;

  const workbookXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ` +
    `xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
    `<sheets><sheet name="Installation Reports" sheetId="1" r:id="rId1"/></sheets>` +
    `</workbook>`;

  const workbookRelsXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>` +
    `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
    `</Relationships>`;

  const rootRelsXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>` +
    `</Relationships>`;

  const contentTypesXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
    `<Default Extension="xml" ContentType="application/xml"/>` +
    `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
    `<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>` +
    `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` +
    `</Types>`;

  return buildZipArchive([
    { name: "[Content_Types].xml", data: Buffer.from(contentTypesXml, "utf8") },
    { name: "_rels/.rels", data: Buffer.from(rootRelsXml, "utf8") },
    { name: "xl/workbook.xml", data: Buffer.from(workbookXml, "utf8") },
    { name: "xl/_rels/workbook.xml.rels", data: Buffer.from(workbookRelsXml, "utf8") },
    { name: "xl/styles.xml", data: Buffer.from(stylesXml, "utf8") },
    { name: "xl/worksheets/sheet1.xml", data: Buffer.from(worksheetXml, "utf8") },
  ]);
}

// =============================================================================
// PDF Exporter (WinAnsi-safe via pdf-lib)
// =============================================================================

function safePdfText(value: string | null | undefined, fallback = "-"): string {
  const raw = (value ?? "").trim();
  if (!raw) return fallback;
  return raw
    .replace(/₹/g, "Rs. ")
    .replace(/—|–/g, "-")
    .replace(/•|·/g, "|")
    .replace(/[^\x20-\x7E\n]/g, " ");
}

function wrapPdfLines(text: string, maxChars: number): string[] {
  const clean = safePdfText(text, "-").replace(/\r/g, "");
  const out: string[] = [];
  for (const rawLine of clean.split("\n")) {
    const words = rawLine.trim().split(/\s+/);
    let cur = "";
    for (const word of words) {
      if ((cur + " " + word).trim().length > maxChars) {
        if (cur) out.push(cur);
        cur = word;
      } else {
        cur = (cur + " " + word).trim();
      }
    }
    if (cur) out.push(cur);
  }
  return out.length > 0 ? out : ["-"];
}

export async function buildMachineExportPdf(
  machines: MachineListItem[],
  fields: MachineReportFieldDefinition[],
  companyName: string
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  const isTableLayout = machines.length > 1 && fields.length <= 7;
  const pageDims: [number, number] = isTableLayout
    ? [841.89, 595.28] // A4 Landscape for wide tabular exports
    : [595.28, 841.89]; // A4 Portrait for detailed machine report cards

  const [pageWidth, pageHeight] = pageDims;
  const margin = 36;
  const contentWidth = pageWidth - margin * 2;

  let page = doc.addPage(pageDims);
  let y = pageHeight - 40;

  const drawPageHeader = () => {
    page.drawText(safePdfText(companyName, "Company OS"), {
      x: margin,
      y,
      size: 13,
      font: bold,
      color: rgb(0.06, 0.09, 0.16),
    });
    page.drawText("MACHINE INSTALLATION REPORTS", {
      x: pageWidth - margin - 185,
      y,
      size: 10,
      font: bold,
      color: rgb(0.15, 0.39, 0.92),
    });
    y -= 14;
    page.drawText(
      `Generated ${new Date().toISOString().slice(0, 10)} | Records: ${machines.length} | Columns: ${fields.length}`,
      {
        x: margin,
        y,
        size: 8.5,
        font,
        color: rgb(0.39, 0.45, 0.55),
      }
    );
    y -= 10;
    page.drawLine({
      start: { x: margin, y },
      end: { x: pageWidth - margin, y },
      thickness: 0.75,
      color: rgb(0.85, 0.88, 0.92),
    });
    y -= 16;
  };

  drawPageHeader();

  if (machines.length === 0) {
    page.drawText("No machine installation records match the selected filters.", {
      x: margin,
      y,
      size: 10,
      font,
      color: rgb(0.39, 0.45, 0.55),
    });
    return doc.save();
  }

  if (isTableLayout) {
    const colWidth = contentWidth / fields.length;
    const maxCharsPerCell = Math.max(10, Math.floor((colWidth - 8) / 4.8));

    const drawTableHeader = () => {
      page.drawRectangle({
        x: margin,
        y: y - 4,
        width: contentWidth,
        height: 18,
        color: rgb(0.12, 0.16, 0.23),
      });
      fields.forEach((f, idx) => {
        page.drawText(safePdfText(f.label).slice(0, maxCharsPerCell), {
          x: margin + idx * colWidth + 4,
          y: y + 1,
          size: 8,
          font: bold,
          color: rgb(1, 1, 1),
        });
      });
      y -= 20;
    };

    drawTableHeader();

    for (const m of machines) {
      if (y < 48) {
        page = doc.addPage(pageDims);
        y = pageHeight - 40;
        drawPageHeader();
        drawTableHeader();
      }
      fields.forEach((f, idx) => {
        const val = safePdfText(getMachineFieldValue(m, f.key), "-").replace(
          /\s+/g,
          " "
        );
        page.drawText(val.slice(0, maxCharsPerCell), {
          x: margin + idx * colWidth + 4,
          y,
          size: 8,
          font,
          color: rgb(0.09, 0.12, 0.18),
        });
      });
      y -= 13;
      page.drawLine({
        start: { x: margin, y: y + 3 },
        end: { x: pageWidth - margin, y: y + 3 },
        thickness: 0.4,
        color: rgb(0.9, 0.92, 0.95),
      });
      y -= 4;
    }
  } else {
    for (const m of machines) {
      if (y < 110) {
        page = doc.addPage(pageDims);
        y = pageHeight - 40;
        drawPageHeader();
      }

      const cardTitle = safePdfText(
        `${m.machine_code} - ${[m.brand, m.model_name].filter(Boolean).join(" ")}${
          m.customer?.business_name ? ` | ${m.customer.business_name}` : ""
        }`
      ).slice(0, 92);

      page.drawRectangle({
        x: margin,
        y: y - 4,
        width: contentWidth,
        height: 18,
        color: rgb(0.94, 0.96, 0.99),
      });
      page.drawText(cardTitle, {
        x: margin + 6,
        y: y + 1,
        size: 9,
        font: bold,
        color: rgb(0.06, 0.09, 0.16),
      });
      y -= 20;

      for (const f of fields) {
        const rawVal = getMachineFieldValue(m, f.key) || "-";
        const lines = wrapPdfLines(rawVal, 64);
        const neededHeight = lines.length * 11 + 4;
        if (y - neededHeight < 42) {
          page = doc.addPage(pageDims);
          y = pageHeight - 40;
          drawPageHeader();
        }
        page.drawText(`${safePdfText(f.label)}:`, {
          x: margin + 6,
          y,
          size: 8.2,
          font: bold,
          color: rgb(0.35, 0.41, 0.5),
        });
        for (const line of lines) {
          page.drawText(line, {
            x: margin + 150,
            y,
            size: 8.2,
            font,
            color: rgb(0.09, 0.12, 0.18),
          });
          y -= 11;
        }
        y -= 2;
      }

      y -= 8;
    }
  }

  return doc.save();
}
