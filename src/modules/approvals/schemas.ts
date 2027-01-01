import { z } from "zod";

export const APPROVAL_REQUEST_TYPES = [
  { value: "assignment_approval", label: "Assignment Approval" },
  { value: "conflict_override", label: "Calendar Conflict Override" },
  { value: "record_change", label: "Important Record Change" },
  { value: "admin_action", label: "Administrative Action" },
  { value: "leave_request", label: "Leave Request" },
  { value: "attendance_regularization", label: "Attendance Regularization" },
] as const;

export const createApprovalRequestSchema = z.object({
  requestType: z.enum([
    "conflict_override",
    "assignment_approval",
    "record_change",
    "admin_action",
    "leave_request",
    "attendance_regularization",
  ]),
  entityType: z.string().trim().min(2).max(60),
  entityId: z.string().uuid(),
  reason: z.string().trim().min(5, "Reason is required").max(1000),
  payload: z.record(z.string(), z.unknown()).default({}),
});

export const decideApprovalSchema = z.object({
  id: z.string().uuid(),
  decision: z.enum(["approved", "rejected", "cancelled"]),
  decisionNote: z.string().trim().max(1000).optional().default(""),
});
