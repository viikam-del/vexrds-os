export type MachineExportFormat = "xlsx" | "csv" | "pdf" | "json";

export type MachineReportFieldGroup =
  | "Machine"
  | "Customer & Site"
  | "Installation Report"
  | "Warranty & Service";

export interface MachineReportFieldDefinition {
  key: string;
  label: string;
  group: MachineReportFieldGroup;
  defaultSelected?: boolean;
}

export const MACHINE_REPORT_FIELDS: readonly MachineReportFieldDefinition[] = [
  // Machine
  { key: "machine_code", label: "Machine ID", group: "Machine", defaultSelected: true },
  { key: "brand", label: "Brand", group: "Machine", defaultSelected: true },
  { key: "model_name", label: "Model Name", group: "Machine", defaultSelected: true },
  { key: "product_sku", label: "Catalog SKU", group: "Machine", defaultSelected: false },
  { key: "serial_number", label: "Serial Number", group: "Machine", defaultSelected: true },
  { key: "operational_status", label: "Operational Status", group: "Machine", defaultSelected: true },

  // Customer & Site
  { key: "customer_code", label: "Customer Code", group: "Customer & Site", defaultSelected: false },
  { key: "customer_name", label: "Customer Name", group: "Customer & Site", defaultSelected: true },
  { key: "customer_phone", label: "Customer Phone", group: "Customer & Site", defaultSelected: false },
  { key: "site_name", label: "Site / Location", group: "Customer & Site", defaultSelected: true },
  { key: "site_city", label: "City", group: "Customer & Site", defaultSelected: true },
  { key: "site_address", label: "Site Address", group: "Customer & Site", defaultSelected: false },

  // Installation Report
  { key: "purchase_date", label: "Purchase Date", group: "Installation Report", defaultSelected: false },
  { key: "installation_date", label: "Installation Date", group: "Installation Report", defaultSelected: true },
  { key: "installation_engineer", label: "Installation Engineer", group: "Installation Report", defaultSelected: true },
  { key: "installation_ticket_number", label: "Installation Ticket #", group: "Installation Report", defaultSelected: true },
  { key: "installation_visit_status", label: "Commissioning Status", group: "Installation Report", defaultSelected: true },
  { key: "installation_completed_at", label: "Commissioning Completed", group: "Installation Report", defaultSelected: false },
  { key: "installation_report_number", label: "Installation Report #", group: "Installation Report", defaultSelected: true },
  { key: "installation_findings", label: "Technical Findings", group: "Installation Report", defaultSelected: false },
  { key: "installation_work_performed", label: "Work Performed", group: "Installation Report", defaultSelected: true },
  { key: "installation_recommendations", label: "Recommendations", group: "Installation Report", defaultSelected: false },
  { key: "customer_acknowledged_by", label: "Customer Sign-Off Name", group: "Installation Report", defaultSelected: true },
  { key: "customer_confirmed", label: "Customer Confirmed", group: "Installation Report", defaultSelected: false },
  { key: "customer_rating", label: "Customer Rating", group: "Installation Report", defaultSelected: false },
  { key: "attachments_count", label: "Uploaded Report Files", group: "Installation Report", defaultSelected: false },

  // Warranty & Service
  { key: "warranty_start_date", label: "Warranty Start", group: "Warranty & Service", defaultSelected: false },
  { key: "warranty_end_date", label: "Warranty End", group: "Warranty & Service", defaultSelected: true },
  { key: "warranty_status", label: "Warranty Status", group: "Warranty & Service", defaultSelected: true },
  { key: "total_tickets", label: "Total Service Tickets", group: "Warranty & Service", defaultSelected: false },
  { key: "open_tickets", label: "Open Tickets", group: "Warranty & Service", defaultSelected: false },
  { key: "notes", label: "Machine Notes", group: "Warranty & Service", defaultSelected: false },
] as const;

export type MachineReportFieldKey =
  (typeof MACHINE_REPORT_FIELDS)[number]["key"];

export const DEFAULT_MACHINE_REPORT_FIELDS: string[] = MACHINE_REPORT_FIELDS
  .filter((f) => f.defaultSelected)
  .map((f) => f.key);

export const MACHINE_REPORT_PRESETS: Array<{
  id: string;
  label: string;
  fields: string[];
}> = [
  {
    id: "installation_report",
    label: "Installation Report",
    fields: [
      "machine_code",
      "brand",
      "model_name",
      "serial_number",
      "customer_name",
      "site_name",
      "site_city",
      "installation_date",
      "installation_engineer",
      "installation_ticket_number",
      "installation_visit_status",
      "installation_report_number",
      "installation_work_performed",
      "customer_acknowledged_by",
    ],
  },
  {
    id: "asset_warranty",
    label: "Asset & Warranty Sheet",
    fields: [
      "machine_code",
      "brand",
      "model_name",
      "product_sku",
      "serial_number",
      "customer_name",
      "site_city",
      "operational_status",
      "installation_date",
      "warranty_start_date",
      "warranty_end_date",
      "warranty_status",
      "total_tickets",
      "open_tickets",
    ],
  },
  {
    id: "full_registry",
    label: "All Fields",
    fields: MACHINE_REPORT_FIELDS.map((f) => f.key),
  },
];

export const MACHINE_EXPORT_FORMATS: Array<{
  value: MachineExportFormat;
  label: string;
  ext: string;
}> = [
  { value: "xlsx", label: "Excel (.xlsx)", ext: "xlsx" },
  { value: "csv", label: "CSV (.csv)", ext: "csv" },
  { value: "pdf", label: "PDF Report (.pdf)", ext: "pdf" },
  { value: "json", label: "JSON (.json)", ext: "json" },
];
