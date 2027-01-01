export type EmployeeStatus = "invited" | "active" | "inactive";
export type CustomerStatus = "active" | "prospect" | "inactive" | "archived";
export type OverrideEffect = "allow" | "deny";

export interface CompanyRow {
  id: string;
  name: string;
  slug: string;
  industry: string;
  currency: string;
  timezone: string;
  working_hours: Record<
    string,
    { enabled: boolean; start: string | null; end: string | null }
  >;
  contact_email: string | null;
  contact_phone: string | null;
  address: Record<string, string>;
  logo_storage_path: string | null;
  settings: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface EmployeeRow {
  id: string;
  company_id: string;
  auth_user_id: string | null;
  employee_code: string;
  full_name: string;
  email: string;
  phone: string | null;
  designation: string;
  reporting_manager_id: string | null;
  avatar_storage_path: string | null;
  status: EmployeeStatus;
  is_field_eligible: boolean;
  working_hours_override: Record<string, unknown> | null;
  notification_preferences: Record<string, boolean>;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface RoleRow {
  id: string;
  company_id: string;
  code: string;
  name: string;
  description: string | null;
  is_system: boolean;
  created_at: string;
  updated_at: string;
}

export interface PermissionRow {
  id: string;
  module: string;
  action: string;
  description: string | null;
}

export interface CapabilityRow {
  id: string;
  company_id: string;
  code: string;
  name: string;
  category: string;
  description: string | null;
}

export interface SystemConfigRow {
  id: string;
  company_id: string;
  config_type: string;
  code: string;
  label: string;
  color: string;
  sort_order: number;
  is_default: boolean;
  is_active: boolean;
  metadata: Record<string, unknown>;
}

export interface CustomerRow {
  id: string;
  company_id: string;
  customer_code: string;
  business_name: string;
  normalized_name: string;
  category: string;
  relationship_manager_id: string | null;
  billing_address: Record<string, string>;
  shipping_address: Record<string, string>;
  primary_phone: string | null;
  primary_email: string | null;
  gst_tax_id: string | null;
  status: CustomerStatus;
  notes: string | null;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface CustomerContactRow {
  id: string;
  company_id: string;
  customer_id: string;
  full_name: string;
  designation: string | null;
  department: string | null;
  phones: string[];
  emails: string[];
  is_primary: boolean;
  notes: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface CustomerLocationRow {
  id: string;
  company_id: string;
  customer_id: string;
  location_name: string;
  address_line1: string;
  address_line2: string | null;
  city: string;
  state: string | null;
  postal_code: string | null;
  country: string;
  site_contact_id: string | null;
  is_primary: boolean;
  notes: string | null;
  lat?: number | null;
  lng?: number | null;
  geofence_radius_m?: number;
  geo_source?: GeoSource | null;
  geo_updated_at?: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface AttachmentRow {
  id: string;
  company_id: string;
  entity_type: string;
  entity_id: string;
  bucket_name: string;
  storage_path: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  uploaded_by: string | null;
  created_at: string;
}

export interface RecordCommentRow {
  id: string;
  company_id: string;
  entity_type: string;
  entity_id: string;
  author_id: string;
  body: string;
  is_internal: boolean;
  created_at: string;
  updated_at: string;
}

export interface NotificationRow {
  id: string;
  company_id: string;
  recipient_employee_id: string;
  type: string;
  title: string;
  body: string;
  entity_type: string | null;
  entity_id: string | null;
  action_url: string | null;
  is_read: boolean;
  read_at: string | null;
  created_at: string;
}

export interface ActivityLogRow {
  id: string;
  company_id: string;
  actor_employee_id: string | null;
  action: string;
  summary: string;
  entity_type: string;
  entity_id: string;
  customer_id: string | null;
  metadata: Record<string, unknown>;
  occurred_at: string;
}

export interface AuditLogRow {
  id: string;
  company_id: string;
  actor_user_id: string | null;
  actor_employee_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  previous_values: Record<string, unknown> | null;
  new_values: Record<string, unknown> | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

export type InviteStatus =
  | "pending"
  | "accepted"
  | "declined"
  | "suggested_reschedule";

export type EventStatus =
  | "scheduled"
  | "completed"
  | "cancelled"
  | "rescheduled";

export type TaskStatus =
  | "todo"
  | "in_progress"
  | "blocked"
  | "done"
  | "cancelled";

export type PriorityLevel = "low" | "medium" | "high" | "urgent";

export interface EmployeeUnavailabilityRow {
  id: string;
  company_id: string;
  employee_id: string;
  type: "leave" | "training" | "blocked";
  start_at: string;
  end_at: string;
  reason: string | null;
  approved_by: string | null;
  created_at: string;
}

export interface CalendarEventRow {
  id: string;
  company_id: string;
  title: string;
  category_code: string;
  module_source: "calendar" | "crm" | "service" | "tasks" | "internal";
  description: string | null;
  customer_id: string | null;
  opportunity_id: string | null;
  service_ticket_id: string | null;
  service_visit_id: string | null;
  location_text: string | null;
  start_at: string;
  end_at: string;
  primary_employee_id: string;
  priority: PriorityLevel;
  reminder_minutes: number | null;
  status: EventStatus;
  conflict_override_reason: string | null;
  conflict_overridden_by: string | null;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface EventParticipantRow {
  event_id: string;
  employee_id: string;
  role_type: "primary" | "supporting";
  invite_status: InviteStatus;
  suggested_start_at: string | null;
  suggested_end_at: string | null;
  response_note: string | null;
  responded_at: string | null;
  created_at: string;
}

export interface TaskRow {
  id: string;
  company_id: string;
  title: string;
  description: string | null;
  owner_id: string;
  due_at: string | null;
  priority: PriorityLevel;
  status: TaskStatus;
  entity_type: "customer" | "lead" | "opportunity" | "ticket" | "machine" | "internal";
  entity_id: string | null;
  customer_id: string | null;
  completed_at: string | null;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export type LeadStatus =
  | "new"
  | "contacted"
  | "qualified"
  | "converted"
  | "archived";

export type InteractionType =
  | "call"
  | "meeting"
  | "visit"
  | "demo"
  | "discussion"
  | "note"
  | "status_change";

export interface LeadRow {
  id: string;
  company_id: string;
  lead_code: string;
  lead_name: string;
  business_name: string | null;
  contact_person: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  city: string | null;
  location_label: string | null;
  business_category: string | null;
  product_interest: string | null;
  requirements: string | null;
  estimated_value: number | null;
  source_code: string;
  priority: PriorityLevel;
  assigned_to: string;
  status_code: LeadStatus;
  next_followup_at: string | null;
  notes: string | null;
  converted_customer_id: string | null;
  converted_at: string | null;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface SalesOpportunityRow {
  id: string;
  company_id: string;
  opportunity_code: string;
  title: string;
  customer_id: string | null;
  lead_id: string | null;
  stage_code: string;
  estimated_value: number;
  currency: string;
  probability: number;
  priority: PriorityLevel;
  owner_id: string;
  next_action: string | null;
  next_action_due_at: string | null;
  no_further_action_reason: string | null;
  expected_close_date: string | null;
  won_at: string | null;
  lost_at: string | null;
  lost_reason: string | null;
  notes: string | null;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface CustomerInteractionRow {
  id: string;
  company_id: string;
  customer_id: string | null;
  lead_id: string | null;
  opportunity_id: string | null;
  interaction_type: InteractionType;
  summary: string;
  details: string | null;
  employee_id: string;
  occurred_at: string;
  created_at: string;
}

export interface FollowUpRow {
  id: string;
  company_id: string;
  title: string;
  description: string | null;
  customer_id: string | null;
  lead_id: string | null;
  opportunity_id: string | null;
  assigned_to: string;
  due_at: string;
  reminder_at: string | null;
  priority: PriorityLevel;
  status: "pending" | "completed" | "cancelled";
  completed_at: string | null;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export type ProductType = "machine" | "consumable" | "spare_part" | "accessory";
export type MachineOperationalStatus =
  | "pending_install"
  | "active"
  | "under_repair"
  | "decommissioned";

export interface ProductRow {
  id: string;
  company_id: string;
  sku: string;
  name: string;
  brand: string;
  model: string;
  category_code: string;
  product_type: ProductType;
  description: string | null;
  specifications: Record<string, string | number | boolean>;
  image_urls: string[];
  stock_qty: number;
  reorder_level: number;
  unit_of_measure: string;
  unit_price: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface MachineInstanceRow {
  id: string;
  company_id: string;
  machine_code: string;
  customer_id: string;
  customer_location_id: string | null;
  product_id: string | null;
  brand: string;
  model_name: string;
  serial_number: string | null;
  purchase_date: string | null;
  installation_date: string | null;
  warranty_start_date: string | null;
  warranty_end_date: string | null;
  installation_engineer_id: string | null;
  operational_status: MachineOperationalStatus;
  notes: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export type VisitStatus =
  | "scheduled"
  | "accepted"
  | "en_route"
  | "arrived"
  | "in_progress"
  | "waiting_parts"
  | "escalated"
  | "completed"
  | "cancelled";

export interface ServiceTicketRow {
  id: string;
  company_id: string;
  ticket_number: string;
  customer_id: string;
  contact_id: string | null;
  location_id: string | null;
  machine_id: string | null;
  machine_serial_snapshot: string | null;
  service_category_code: string;
  priority: PriorityLevel;
  status_code: string;
  problem_description: string;
  reported_at: string;
  primary_engineer_id: string | null;
  scheduled_at: string | null;
  assigned_at: string | null;
  first_response_at: string | null;
  resolved_at: string | null;
  closed_at: string | null;
  internal_notes: string | null;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface ServiceVisitRow {
  id: string;
  company_id: string;
  ticket_id: string;
  visit_number: number;
  lead_engineer_id: string;
  visit_status: VisitStatus;
  assigned_at: string;
  scheduled_start_at: string;
  scheduled_end_at: string;
  actual_arrival_at: string | null;
  service_start_at: string | null;
  service_end_at: string | null;
  diagnosis: string | null;
  work_performed: string | null;
  technical_findings: string | null;
  engineer_notes: string | null;
  customer_feedback: string | null;
  customer_rating?: number | null;
  customer_confirmed: boolean;
  customer_acknowledged_by: string | null;
  customer_acknowledged_at: string | null;
  customer_signature_data_url: string | null;
  client_sync_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface VisitPartUsedRow {
  id: string;
  company_id: string;
  visit_id: string;
  product_id: string | null;
  part_name: string;
  part_number: string | null;
  quantity: number;
  notes: string | null;
  created_at: string;
}

export interface ServiceReportRow {
  id: string;
  company_id: string;
  ticket_id: string;
  visit_id: string;
  report_number: string;
  resolution_status: string;
  recommendations: string | null;
  pdf_storage_path: string | null;
  generated_by: string | null;
  generated_at: string;
}

export interface ProductCompatibilityRow {
  id: string;
  company_id: string;
  machine_product_id: string;
  compatible_product_id: string;
  compatibility_type: "consumable" | "spare_part" | "accessory";
  notes: string | null;
  created_by: string | null;
  created_at: string;
}

export type KbArticleType =
  | "manual"
  | "installation_guide"
  | "troubleshooting"
  | "technical_pdf"
  | "brochure"
  | "video"
  | "error_code_ref"
  | "sop"
  | "technical_note";

export interface KbMediaLink {
  label: string;
  url: string;
  kind: "google_drive" | "video" | "brochure" | "other";
}

export interface KbArticleRow {
  id: string;
  company_id: string;
  article_code: string;
  title: string;
  article_type: KbArticleType;
  product_category_code: string | null;
  brand: string | null;
  product_id: string | null;
  problem_category: string | null;
  error_code: string | null;
  technical_topic: string | null;
  summary: string | null;
  content_markdown: string;
  video_url: string | null;
  media_links?: KbMediaLink[];
  tags: string[];
  is_published: boolean;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export type ApprovalRequestType =
  | "conflict_override"
  | "assignment_approval"
  | "record_change"
  | "admin_action"
  | "leave_request"
  | "attendance_regularization";

export type ApprovalStatus = "pending" | "approved" | "rejected" | "cancelled";

export interface ApprovalRequestRow {
  id: string;
  company_id: string;
  request_type: ApprovalRequestType;
  entity_type: string;
  entity_id: string;
  requested_by: string;
  approver_id: string | null;
  payload: Record<string, unknown>;
  reason: string;
  status: ApprovalStatus;
  decision_note: string | null;
  decided_at: string | null;
  created_at: string;
}

export type AutomationTriggerType =
  | "repeat_machine_breakdown"
  | "warranty_expiry_followup"
  | "urgent_ticket_unassigned"
  | "overdue_followup_digest";

export interface AutomationRuleRow {
  id: string;
  company_id: string;
  rule_code: string;
  name: string;
  description: string | null;
  trigger_type: AutomationTriggerType;
  threshold_days: number;
  threshold_count: number;
  is_active: boolean;
  last_run_at: string | null;
  runs_count: number;
  created_at: string;
  updated_at: string;
}

export interface AiInteractionLogRow {
  id: string;
  company_id: string;
  employee_id: string;
  mode: "assistant_qa" | "business_card_ocr" | "voice_to_crm" | "predictive_summary";
  provider: string;
  prompt_summary: string;
  citations: Array<{ kind: string; code: string; title: string; href: string }>;
  created_at: string;
}

export type AmcContractType = "comprehensive" | "non_comprehensive" | "pm_only";
export type AmcContractStatus = "active" | "expiring_soon" | "expired" | "cancelled";

export interface AmcContractRow {
  id: string;
  company_id: string;
  contract_number: string;
  customer_id: string;
  machine_id: string;
  contract_type: AmcContractType;
  start_date: string;
  end_date: string;
  pm_frequency_days: number;
  visits_included: number;
  visits_used: number;
  sla_response_hours: number;
  annual_value: number;
  status: AmcContractStatus;
  next_pm_due_date: string | null;
  renewal_opportunity_id: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export type SalesQuoteStatus =
  | "draft"
  | "sent"
  | "accepted"
  | "rejected"
  | "expired";

export interface SalesQuoteRow {
  id: string;
  company_id: string;
  quote_number: string;
  opportunity_id: string;
  customer_id: string | null;
  title: string;
  status: SalesQuoteStatus;
  valid_until: string | null;
  currency: string;
  tax_rate: number;
  subtotal: number;
  tax_amount: number;
  total_amount: number;
  terms_notes: string | null;
  sent_at: string | null;
  accepted_at: string | null;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface SalesQuoteItemRow {
  id: string;
  company_id: string;
  quote_id: string;
  product_id: string | null;
  item_name: string;
  sku_snapshot: string | null;
  description: string | null;
  quantity: number;
  unit_price: number;
  discount_pct: number;
  line_total: number;
  sort_order: number;
}

export interface CustomerShareLinkRow {
  id: string;
  company_id: string;
  token: string;
  entity_type: "service_visit_report" | "service_ticket" | "kb_document";
  entity_id: string;
  expires_at: string;
  view_count: number;
  created_by: string | null;
  created_at: string;
}

export type GeoSource = "manual" | "gps_capture" | "map_link" | "geocoded";

export type AttendanceMode =
  | "home_exclusion_only"
  | "office_and_home"
  | "office_only"
  | "unrestricted";

export type AttendanceStatus =
  | "present"
  | "half_day"
  | "absent"
  | "paid_leave"
  | "unpaid_leave"
  | "holiday"
  | "week_off";

export type LeaveType = "casual" | "sick" | "earned" | "unpaid" | "comp_off";

export type LeavePortion = "none" | "full" | "first_half" | "second_half";

export type LeavePayType = "paid" | "unpaid";

export type CheckpointType =
  | "check_in"
  | "travel_start"
  | "stop_arrive"
  | "stop_leave"
  | "check_out"
  | "manual_ping";

export type CheckpointSource = "pwa_manual" | "visit_sync" | "native_bg";

export type VerificationStatus =
  | "not_checked"
  | "pending"
  | "verified"
  | "mismatch"
  | "failed";

export type GeofenceResult = "allowed" | "flagged" | "blocked_override";

export type HolidayType = "public" | "optional" | "company";

export type LeaveRequestStatus =
  | "pending"
  | "approved"
  | "rejected"
  | "cancelled";

export interface AttendancePolicyRow {
  id: string;
  company_id: string;
  rollout_date: string;
  office_name: string | null;
  office_address: string | null;
  office_lat: number | null;
  office_lng: number | null;
  office_radius_m: number;
  default_home_exclusion_radius_m: number;
  default_attendance_mode: AttendanceMode;
  shift_grace_minutes: number;
  half_day_threshold_minutes: number;
  full_day_threshold_minutes: number;
  unknown_stop_threshold_minutes: number;
  max_gps_accuracy_m: number;
  require_selfie_on_punch: boolean;
  default_annual_leave_quota: Record<string, number>;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface EmployeeAttendanceProfileRow {
  employee_id: string;
  company_id: string;
  joining_date: string | null;
  home_address: string | null;
  home_lat: number | null;
  home_lng: number | null;
  home_exclusion_radius_m: number | null;
  attendance_mode: AttendanceMode | null;
  reference_selfie_path: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface AttendanceDayRow {
  id: string;
  company_id: string;
  employee_id: string;
  attendance_date: string;
  status: AttendanceStatus;
  computed_status: AttendanceStatus | null;
  is_late: boolean;
  is_field_duty: boolean;
  leave_portion: LeavePortion;
  leave_pay_type: LeavePayType | null;
  check_in_at: string | null;
  check_out_at: string | null;
  worked_minutes: number;
  late_minutes: number;
  is_flagged: boolean;
  flags: string[];
  is_manual_override: boolean;
  override_reason: string | null;
  overridden_by: string | null;
  overridden_at: string | null;
  source_leave_request_id: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface LocationCheckpointRow {
  id: string;
  company_id: string;
  employee_id: string;
  attendance_day_id: string | null;
  attendance_date: string;
  checkpoint_type: CheckpointType;
  source: CheckpointSource;
  captured_at: string;
  server_received_at: string;
  lat: number;
  lng: number;
  accuracy_m: number | null;
  distance_from_home_m: number | null;
  distance_from_office_m: number | null;
  matched_customer_id: string | null;
  matched_customer_location_id: string | null;
  matched_distance_m: number | null;
  service_visit_id: string | null;
  calendar_event_id: string | null;
  label: string | null;
  selfie_storage_path: string | null;
  verification_status: VerificationStatus;
  verification_score: number | null;
  geofence_result: GeofenceResult;
  flags: string[];
  client_sync_id: string | null;
  notes: string | null;
  created_at: string;
}

export interface CompanyHolidayRow {
  id: string;
  company_id: string;
  holiday_date: string;
  name: string;
  holiday_type: HolidayType;
  is_active: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface LeaveRequestRow {
  id: string;
  company_id: string;
  employee_id: string;
  leave_type: LeaveType;
  start_date: string;
  end_date: string;
  is_half_day: boolean;
  half_day_period: "first_half" | "second_half" | null;
  days_count: number;
  reason: string;
  status: LeaveRequestStatus;
  approval_request_id: string | null;
  unavailability_id: string | null;
  decided_by: string | null;
  decision_note: string | null;
  decided_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface LeaveBalanceRow {
  id: string;
  company_id: string;
  employee_id: string;
  year: number;
  leave_type: LeaveType;
  allocated_days: number;
  carried_forward_days: number;
  used_days: number;
  updated_at: string;
}

export interface PushSubscriptionRow {
  id: string;
  company_id: string;
  employee_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  user_agent: string | null;
  created_at: string;
  updated_at: string;
  last_used_at: string | null;
}
