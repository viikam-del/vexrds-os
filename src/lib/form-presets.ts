export const PRINT_INTEREST_CHIPS = [
  { label: "DTF 60cm + Shaker", value: "DTF 60cm + Powder Shaker" },
  { label: "Sublimation Printer", value: "Sublimation Roll-to-Roll Printer" },
  { label: "UV Flatbed", value: "UV Flatbed Printer" },
  { label: "UV Hybrid 2513", value: "UV Hybrid 2513 Printer" },
  { label: "Inks & PET Film", value: "Printing Inks & Consumables" },
  { label: "Spare Parts / Heads", value: "Printheads & Spare Parts" },
] as const;

export const TICKET_SYMPTOM_CHIPS = [
  {
    label: "Printhead Nozzle Clog",
    value: "Printhead nozzle drop / banding during test print.",
  },
  {
    label: "White Ink Circulation",
    value: "White ink circulation / damper flow irregularity.",
  },
  {
    label: "Carriage / Encoder Fault",
    value: "Carriage stalling or encoder strip sensor alarm.",
  },
  {
    label: "UV Lamp / Curing Issue",
    value: "UV curing lamp power or shutter fault.",
  },
  {
    label: "Heater / Dryer Issue",
    value: "Platen or powder shaker curing heater mismatch.",
  },
  {
    label: "RIP / Board Error",
    value: "RIP software connection drop or mainboard communication error.",
  },
  {
    label: "Machine Installation",
    value: "New machine unloading, leveling, ink charging, and operator training.",
  },
  {
    label: "PM Service Visit",
    value: "Scheduled preventive maintenance, capping flush, and calibration.",
  },
] as const;

export const TASK_PRESET_CHIPS = [
  { label: "Send Machine Quote", value: "Prepare and send formal machine quotation" },
  { label: "Dispatch Consumables", value: "Pack & dispatch ink / PET film order" },
  { label: "Source Spare Part", value: "Check spare part stock & reserve for service" },
  { label: "Site Power Check", value: "Verify 3-phase power, earthing & stabilizer readiness" },
  { label: "Prep Demo Machine", value: "Run nozzle check & prepare demo samples" },
] as const;

export const FOLLOWUP_PRESET_CHIPS = [
  { label: "Quote Approval Call", value: "Follow up on quotation & commercial terms" },
  { label: "Confirm Demo Date", value: "Confirm live machine demonstration slot" },
  { label: "Sample Print Check", value: "Review sample print quality feedback with client" },
  { label: "Ink / Media Reorder", value: "Check monthly ink & consumables stock for reorder" },
  { label: "AMC Renewal", value: "Propose annual preventive maintenance renewal" },
] as const;

export const DEAL_NEXT_ACTION_CHIPS = [
  { label: "Send Formal Quote", value: "Send formal Proforma Invoice / Quotation" },
  { label: "Schedule Live Demo", value: "Schedule live machine demo at showroom" },
  { label: "Run Print Samples", value: "Print & courier customer material test samples" },
  { label: "Site Readiness Check", value: "Confirm factory space, power & ventilation" },
  { label: "Follow up on PO", value: "Follow up for Purchase Order & advance payment" },
] as const;

export const EVENT_DURATION_CHIPS = [
  { label: "30 min", value: "30" },
  { label: "1 hr", value: "60" },
  { label: "2 hrs", value: "120" },
  { label: "Half-day (4h)", value: "240" },
] as const;

export const CATALOG_SPEC_TEMPLATES: Record<string, string> = {
  dtf: [
    "Print Width: 600 mm",
    "Printheads: Dual Epson i3200-A1",
    "Ink Channels: CMYK + White",
    "Curing System: Automated Powder Shaker & Belt Dryer",
    "Power Supply: 220V AC 50Hz (Stabilizer Required)",
  ].join("\n"),
  uv: [
    "Bed / Print Size: 2500 x 1300 mm",
    "Printheads: Ricoh Gen5 / Epson i3200-U1",
    "Ink Configuration: CMYK + White + Varnish",
    "Curing: Dual Water-Cooled LED UV Lamps",
    "Media Thickness: Up to 100 mm",
  ].join("\n"),
  consumable: [
    "Pack Size: 1 Liter Bottle / 100m Roll",
    "Compatibility: Epson i3200 / DX5 / UV-LED Series",
    "Shelf Life: 12 Months Sealed (18–25°C)",
    "Storage: Keep away from direct sunlight & moisture",
  ].join("\n"),
};

export const KB_SOP_TEMPLATE = [
  "## Symptom",
  "- Describe visible print defect, alarm buzzer, or error code on panel.",
  "",
  "## Safety & Pre-Checks",
  "- Power off main breaker / verify earthing voltage (< 2V N-E).",
  "",
  "## Diagnostic & Fix Steps",
  "1. Inspect damper, capping station seal, and encoder strip.",
  "2. Perform nozzle test print before and after cleaning cycle.",
  "",
  "## Parts / Consumables Needed",
  "- Capping top, wiper blade, cleaning solution.",
].join("\n");

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/** Format a local Date as YYYY-MM-DD for <input type="date">. */
export function toLocalDateString(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

/** Format a local Date as YYYY-MM-DDTHH:mm for <input type="datetime-local">. */
export function toLocalDateTimeString(date: Date): string {
  return `${toLocalDateString(date)}T${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

/** Compute quick date presets relative to today at a chosen local hour. */
export function getRelativeDatePreset(
  daysOffset: number,
  hour = 18,
  minute = 0
): { date: string; dateTime: string } {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  d.setHours(hour, minute, 0, 0);
  return {
    date: toLocalDateString(d),
    dateTime: toLocalDateTimeString(d),
  };
}

/** Add minutes to an HH:mm time string, clamping at 23:45 on the same day. */
export function addMinutesToTimeString(timeStr: string, minutes: number): string {
  const [hStr, mStr] = timeStr.split(":");
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return timeStr;
  const total = Math.min(23 * 60 + 45, h * 60 + m + minutes);
  return `${pad2(Math.floor(total / 60))}:${pad2(total % 60)}`;
}

/** Add N years minus 1 day to a YYYY-MM-DD date string for standard annual warranties/AMCs. */
export function addYearsMinusOneDay(isoDate: string, years = 1): string {
  if (!isoDate) return "";
  const d = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(d.getTime())) return "";
  d.setFullYear(d.getFullYear() + years);
  d.setDate(d.getDate() - 1);
  return toLocalDateString(d);
}
