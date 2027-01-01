import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthContext } from "@/core/auth/context";
import { NotFoundError, PermissionError } from "@/core/errors/app-error";

const {
  mockGetCurrentAuthContext,
  mockBuildMonthlyExportCsv,
  mockGetSignedSelfieUrl,
  mockDecideLeaveRequest,
  mockCreateServerSupabaseClient,
  mockCreateNotification,
  mockLogActivity,
  mockWriteAuditLog,
} = vi.hoisted(() => ({
  mockGetCurrentAuthContext: vi.fn(),
  mockBuildMonthlyExportCsv: vi.fn(),
  mockGetSignedSelfieUrl: vi.fn(),
  mockDecideLeaveRequest: vi.fn(),
  mockCreateServerSupabaseClient: vi.fn(),
  mockCreateNotification: vi.fn().mockResolvedValue(undefined),
  mockLogActivity: vi.fn().mockResolvedValue(undefined),
  mockWriteAuditLog: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/core/auth/context", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/core/auth/context")>();
  return {
    ...actual,
    getCurrentAuthContext: mockGetCurrentAuthContext,
  };
});

vi.mock("@/modules/attendance/service", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/modules/attendance/service")>();
  return {
    ...actual,
    buildMonthlyExportCsv: mockBuildMonthlyExportCsv,
    getSignedSelfieUrl: mockGetSignedSelfieUrl,
    decideLeaveRequest: mockDecideLeaveRequest,
  };
});

vi.mock("@/core/db/server", () => ({
  createServerSupabaseClient: mockCreateServerSupabaseClient,
}));

vi.mock("@/core/notifications/notification-service", () => ({
  createNotification: mockCreateNotification,
}));

vi.mock("@/core/activity/activity-service", () => ({
  logActivity: mockLogActivity,
}));

vi.mock("@/core/audit/audit-service", () => ({
  writeAuditLog: mockWriteAuditLog,
}));

import { GET as getAttendanceExport } from "@/app/api/attendance/export/route";
import { GET as getSelfieUrl } from "@/app/api/attendance/selfie-url/route";
import {
  APPROVAL_REQUEST_TYPES,
  createApprovalRequestSchema,
} from "@/modules/approvals/schemas";
import {
  createApprovalRequest,
  decideApprovalRequest,
  listApprovalRequests,
} from "@/modules/approvals/service";
import {
  listLeaveBalances,
  listLeaveRequests,
} from "@/modules/attendance/service";

const COMPANY_ID = "11111111-1111-4111-8111-111111111111";
const EMPLOYEE_ID = "22222222-2222-4222-8222-222222222222";
const DIRECT_REPORT_ID = "33333333-3333-4333-8333-333333333333";
const CHECKPOINT_ID = "44444444-4444-4444-8444-444444444444";
const APPROVAL_ID = "55555555-5555-4555-8555-555555555555";
const LEAVE_ID = "66666666-6666-4666-8666-666666666666";

function makeCtx(permissions: string[]): AuthContext {
  return {
    authUserId: "auth-1",
    email: "user@example.com",
    company: {
      id: COMPANY_ID,
      name: "Vexrds Print Tech",
      slug: "vexrds",
      industry: "printing",
      timezone: "Asia/Kolkata",
      currency: "INR",
      working_hours: {},
      contact_email: null,
      contact_phone: null,
      address: {},
      logo_storage_path: null,
      settings: {},
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
    },
    employee: {
      id: EMPLOYEE_ID,
      company_id: COMPANY_ID,
      auth_user_id: "auth-1",
      employee_code: "EMP-001",
      full_name: "Test User",
      email: "user@example.com",
      phone: null,
      designation: "Engineer",
      reporting_manager_id: null,
      avatar_storage_path: null,
      status: "active",
      is_field_eligible: true,
      working_hours_override: null,
      notification_preferences: {},
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
      deleted_at: null,
    },
    roles: [],
    capabilities: [],
    permissions: permissions as AuthContext["permissions"],
    persona: "management",
  };
}

describe("GET /api/attendance/export", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 when unauthenticated", async () => {
    mockGetCurrentAuthContext.mockResolvedValue(null);
    const req = new NextRequest(
      "http://localhost/api/attendance/export?month=2026-12"
    );
    const res = await getAttendanceExport(req);
    expect(res.status).toBe(401);
  });

  it("returns 403 when missing attendance.export permission", async () => {
    mockGetCurrentAuthContext.mockResolvedValue(makeCtx(["attendance.view_all"]));
    const req = new NextRequest(
      "http://localhost/api/attendance/export?month=2026-12"
    );
    const res = await getAttendanceExport(req);
    expect(res.status).toBe(403);
    expect(mockBuildMonthlyExportCsv).not.toHaveBeenCalled();
  });

  it("returns 400 for invalid or missing month parameter", async () => {
    mockGetCurrentAuthContext.mockResolvedValue(makeCtx(["attendance.export"]));
    for (const url of [
      "http://localhost/api/attendance/export",
      "http://localhost/api/attendance/export?month=2026-13",
      "http://localhost/api/attendance/export?month=2026-00",
      "http://localhost/api/attendance/export?month=2026-1",
    ]) {
      const res = await getAttendanceExport(new NextRequest(url));
      expect(res.status).toBe(400);
    }
    expect(mockBuildMonthlyExportCsv).not.toHaveBeenCalled();
  });

  it("returns CSV attachment with no-store header for valid month", async () => {
    const ctx = makeCtx(["attendance.export"]);
    mockGetCurrentAuthContext.mockResolvedValue(ctx);
    mockBuildMonthlyExportCsv.mockResolvedValue({
      filename: "attendance-2026-12.csv",
      csv: "Employee Code,Name\nEMP-001,Test User",
    });

    const req = new NextRequest(
      "http://localhost/api/attendance/export?month=2026-12"
    );
    const res = await getAttendanceExport(req);

    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("text/csv; charset=utf-8");
    expect(res.headers.get("Content-Disposition")).toBe(
      'attachment; filename="attendance-2026-12.csv"'
    );
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(await res.text()).toContain("EMP-001");
    expect(mockBuildMonthlyExportCsv).toHaveBeenCalledWith(ctx, {
      year: 2026,
      month: 12,
    });
  });
});

describe("GET /api/attendance/selfie-url", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 when unauthenticated", async () => {
    mockGetCurrentAuthContext.mockResolvedValue(null);
    const req = new NextRequest(
      `http://localhost/api/attendance/selfie-url?checkpointId=${CHECKPOINT_ID}`
    );
    const res = await getSelfieUrl(req);
    expect(res.status).toBe(401);
  });

  it("returns 400 when checkpointId is missing or invalid UUID", async () => {
    mockGetCurrentAuthContext.mockResolvedValue(makeCtx(["attendance.view_pii"]));
    for (const url of [
      "http://localhost/api/attendance/selfie-url",
      "http://localhost/api/attendance/selfie-url?checkpointId=not-a-uuid",
    ]) {
      const res = await getSelfieUrl(new NextRequest(url));
      expect(res.status).toBe(400);
    }
    expect(mockGetSignedSelfieUrl).not.toHaveBeenCalled();
  });

  it("maps PermissionError to 403 and NotFoundError / null selfie to 404", async () => {
    mockGetCurrentAuthContext.mockResolvedValue(makeCtx(["attendance.view_own"]));

    mockGetSignedSelfieUrl.mockRejectedValueOnce(
      new PermissionError("attendance", "view_pii")
    );
    const forbiddenRes = await getSelfieUrl(
      new NextRequest(
        `http://localhost/api/attendance/selfie-url?checkpointId=${CHECKPOINT_ID}`
      )
    );
    expect(forbiddenRes.status).toBe(403);

    mockGetSignedSelfieUrl.mockRejectedValueOnce(new NotFoundError("Checkpoint"));
    const missingCpRes = await getSelfieUrl(
      new NextRequest(
        `http://localhost/api/attendance/selfie-url?checkpointId=${CHECKPOINT_ID}`
      )
    );
    expect(missingCpRes.status).toBe(404);

    mockGetSignedSelfieUrl.mockResolvedValueOnce(null);
    const noSelfieRes = await getSelfieUrl(
      new NextRequest(
        `http://localhost/api/attendance/selfie-url?checkpointId=${CHECKPOINT_ID}`
      )
    );
    expect(noSelfieRes.status).toBe(404);
  });

  it("returns signed url with expiresIn: 300 and Cache-Control: no-store", async () => {
    const ctx = makeCtx(["attendance.view_pii"]);
    mockGetCurrentAuthContext.mockResolvedValue(ctx);
    mockGetSignedSelfieUrl.mockResolvedValue("https://signed.example/selfie.jpg");

    const res = await getSelfieUrl(
      new NextRequest(
        `http://localhost/api/attendance/selfie-url?checkpointId=${CHECKPOINT_ID}`
      )
    );

    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(await res.json()).toEqual({
      url: "https://signed.example/selfie.jpg",
      expiresIn: 300,
    });
    expect(mockGetSignedSelfieUrl).toHaveBeenCalledWith(ctx, CHECKPOINT_ID);
  });
});

describe("Approvals schemas & service integration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("includes leave_request and attendance_regularization in schemas", () => {
    const values = APPROVAL_REQUEST_TYPES.map((t) => t.value);
    expect(values).toContain("leave_request");
    expect(values).toContain("attendance_regularization");

    expect(
      createApprovalRequestSchema.safeParse({
        requestType: "leave_request",
        entityType: "leave_request",
        entityId: LEAVE_ID,
        reason: "Family function leave request",
      }).success
    ).toBe(true);

    expect(
      createApprovalRequestSchema.safeParse({
        requestType: "attendance_regularization",
        entityType: "attendance_day",
        entityId: CHECKPOINT_ID,
        reason: "GPS failed inside basement customer site",
      }).success
    ).toBe(true);
  });

  it("scopes listApprovalRequests by role and resolves attendance labels & hrefs", async () => {
    const orCalls: string[] = [];
    const eqCalls: Array<[string, unknown]> = [];

    const makeMockClient = (directReports: Array<{ id: string }>, rows: unknown[]) => {
      const approvalChain = {
        select: vi.fn().mockReturnThis(),
        eq: vi.fn((col: string, val: unknown) => {
          eqCalls.push([col, val]);
          return approvalChain;
        }),
        order: vi.fn().mockReturnThis(),
        or: vi.fn((expr: string) => {
          orCalls.push(expr);
          return approvalChain;
        }),
        then: (resolve: (val: unknown) => void) =>
          Promise.resolve({ data: rows, error: null }).then(resolve),
      };

      const empChain = {
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        is: vi.fn().mockResolvedValue({ data: directReports, error: null }),
      };

      const leaveChain = {
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        in: vi.fn().mockResolvedValue({
          data: [
            {
              id: LEAVE_ID,
              leave_type: "casual",
              start_date: "2026-12-28",
              end_date: "2026-12-29",
              days_count: 2,
            },
          ],
          error: null,
        }),
      };

      return {
        from: vi.fn((table: string) => {
          if (table === "approval_requests") return approvalChain;
          if (table === "employees") return empChain;
          if (table === "leave_requests") return leaveChain;
          throw new Error(`Unexpected table ${table}`);
        }),
      };
    };

    // Case 1: attendance.approve + attendance.view_team (no view_all)
    mockCreateServerSupabaseClient.mockResolvedValueOnce(
      makeMockClient(
        [{ id: DIRECT_REPORT_ID }],
        [
          {
            id: APPROVAL_ID,
            company_id: COMPANY_ID,
            request_type: "leave_request",
            entity_type: "leave_request",
            entity_id: LEAVE_ID,
            requested_by: DIRECT_REPORT_ID,
            approver_id: null,
            payload: {},
            reason: "Personal work",
            status: "pending",
            decision_note: null,
            decided_at: null,
            created_at: "2026-12-27T00:00:00Z",
            requester: null,
            approver: null,
          },
          {
            id: "77777777-7777-4777-8777-777777777777",
            company_id: COMPANY_ID,
            request_type: "attendance_regularization",
            entity_type: "attendance_day",
            entity_id: CHECKPOINT_ID,
            requested_by: DIRECT_REPORT_ID,
            approver_id: null,
            payload: { attendance_date: "2026-12-26", status: "present" },
            reason: "Missed checkout",
            status: "pending",
            decision_note: null,
            decided_at: null,
            created_at: "2026-12-27T00:00:00Z",
            requester: null,
            approver: null,
          },
        ]
      )
    );

    const teamResult = await listApprovalRequests(
      makeCtx(["attendance.approve", "attendance.view_team"])
    );
    expect(orCalls[0]).toBe(
      `requested_by.eq.${EMPLOYEE_ID},and(request_type.in.(leave_request,attendance_regularization),requested_by.in.(${DIRECT_REPORT_ID}))`
    );
    expect(teamResult[0]?.entityHref).toBe("/admin/attendance?tab=approvals");
    expect(teamResult[0]?.entityLabel).toContain("casual leave");
    expect(teamResult[1]?.entityHref).toBe("/admin/attendance?tab=approvals");
    expect(teamResult[1]?.entityLabel).toBe("2026-12-26 · present");

    // Case 2: attendance.approve + attendance.view_all (no admin.approve)
    orCalls.length = 0;
    mockCreateServerSupabaseClient.mockResolvedValueOnce(makeMockClient([], []));
    await listApprovalRequests(
      makeCtx(["attendance.approve", "attendance.view_all"])
    );
    expect(orCalls[0]).toBe(
      `requested_by.eq.${EMPLOYEE_ID},request_type.in.(leave_request,attendance_regularization)`
    );

    // Case 3: regular employee (no approve / analytics) -> own requests only
    eqCalls.length = 0;
    mockCreateServerSupabaseClient.mockResolvedValueOnce(makeMockClient([], []));
    await listApprovalRequests(makeCtx(["attendance.view_own"]));
    expect(eqCalls).toContainEqual(["requested_by", EMPLOYEE_ID]);

    // Case 4: head_engineer WITH admin.approve + analytics.view + attendance.approve + attendance.view_team (no view_all/manage)
    // With direct reports -> attendance types strictly scoped to direct reports; legacy types preserved
    orCalls.length = 0;
    mockCreateServerSupabaseClient.mockResolvedValueOnce(
      makeMockClient([{ id: DIRECT_REPORT_ID }], [])
    );
    await listApprovalRequests(
      makeCtx([
        "admin.approve",
        "analytics.view",
        "attendance.approve",
        "attendance.view_team",
      ])
    );
    expect(orCalls[0]).toBe(
      `requested_by.eq.${EMPLOYEE_ID},request_type.not.in.(leave_request,attendance_regularization),and(request_type.in.(leave_request,attendance_regularization),requested_by.in.(${DIRECT_REPORT_ID}))`
    );

    // Case 5: head_engineer with NO direct reports -> own + legacy types only (no global attendance leak)
    orCalls.length = 0;
    mockCreateServerSupabaseClient.mockResolvedValueOnce(makeMockClient([], []));
    await listApprovalRequests(
      makeCtx([
        "admin.approve",
        "analytics.view",
        "attendance.approve",
        "attendance.view_team",
      ])
    );
    expect(orCalls[0]).toBe(
      `requested_by.eq.${EMPLOYEE_ID},request_type.not.in.(leave_request,attendance_regularization)`
    );

    // Case 6: field_engineer with analytics.view only -> own + legacy types only (no global attendance leak)
    orCalls.length = 0;
    mockCreateServerSupabaseClient.mockResolvedValueOnce(makeMockClient([], []));
    await listApprovalRequests(
      makeCtx(["analytics.view", "attendance.view_own", "attendance.punch"])
    );
    expect(orCalls[0]).toBe(
      `requested_by.eq.${EMPLOYEE_ID},request_type.not.in.(leave_request,attendance_regularization)`
    );

    // Case 7: management_admin (legacy + attendance view_all/manage) -> no .or() restriction
    orCalls.length = 0;
    mockCreateServerSupabaseClient.mockResolvedValueOnce(makeMockClient([], []));
    await listApprovalRequests(
      makeCtx([
        "admin.approve",
        "analytics.view",
        "attendance.approve",
        "attendance.view_all",
        "attendance.manage",
      ])
    );
    expect(orCalls).toHaveLength(0);
  });

  it("blocks head_engineer from company-wide leave requests and non-report leave balances", async () => {
    const NON_REPORT_ID = "88888888-8888-4888-8888-888888888888";
    const headEngCtx = makeCtx([
      "admin.approve",
      "analytics.view",
      "attendance.approve",
      "attendance.view_team",
    ]);

    await expect(
      listLeaveRequests(headEngCtx, { scope: "all" })
    ).rejects.toThrow(PermissionError);

    const empLookupChain = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      is: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({
        data: {
          id: NON_REPORT_ID,
          employee_code: "EMP-999",
          full_name: "Other Employee",
          designation: "Sales Rep",
          reporting_manager_id: null,
          status: "active",
        },
        error: null,
      }),
    };
    const balanceFromMock = vi.fn((table: string) => {
      if (table === "employees") return empLookupChain;
      throw new Error(`Should not query ${table} for non-report`);
    });
    mockCreateServerSupabaseClient.mockResolvedValueOnce({
      from: balanceFromMock,
    });

    await expect(
      listLeaveBalances(headEngCtx, { employeeId: NON_REPORT_ID, year: 2026 })
    ).rejects.toThrow(PermissionError);
    expect(balanceFromMock).not.toHaveBeenCalledWith("leave_balances");
  });

  it("passes p_request_type to list_company_approver_ids in createApprovalRequest", async () => {
    const rpcMock = vi.fn().mockResolvedValue({ data: [], error: null });
    const insertChain = {
      insert: vi.fn().mockReturnThis(),
      select: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({
        data: {
          id: APPROVAL_ID,
          company_id: COMPANY_ID,
          request_type: "leave_request",
          entity_type: "leave_request",
          entity_id: LEAVE_ID,
          requested_by: EMPLOYEE_ID,
          approver_id: null,
          payload: {},
          reason: "Medical leave",
          status: "pending",
          decision_note: null,
          decided_at: null,
          created_at: "2026-12-27T00:00:00Z",
        },
        error: null,
      }),
    };

    mockCreateServerSupabaseClient.mockResolvedValue({
      from: vi.fn(() => insertChain),
      rpc: rpcMock,
    });

    await createApprovalRequest(makeCtx(["attendance.view_own"]), {
      requestType: "leave_request",
      entityType: "leave_request",
      entityId: LEAVE_ID,
      reason: "Medical leave",
      payload: {},
    });

    expect(rpcMock).toHaveBeenCalledWith("list_company_approver_ids", {
      p_request_type: "leave_request",
    });
  });

  it("delegates leave_request and attendance_regularization in decideApprovalRequest without direct .update()", async () => {
    const updateMock = vi.fn();
    const rpcMock = vi.fn();

    // 1. leave_request -> decideLeaveRequest
    const leaveApprovalRow = {
      id: APPROVAL_ID,
      company_id: COMPANY_ID,
      request_type: "leave_request",
      entity_type: "leave_request",
      entity_id: LEAVE_ID,
      requested_by: DIRECT_REPORT_ID,
      approver_id: null,
      payload: {},
      reason: "Family leave",
      status: "pending",
      decision_note: null,
      decided_at: null,
      created_at: "2026-12-27T00:00:00Z",
    };

    const leaveTableChain = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({ data: leaveApprovalRow, error: null }),
      single: vi.fn().mockResolvedValue({
        data: { ...leaveApprovalRow, status: "approved", approver_id: EMPLOYEE_ID },
        error: null,
      }),
      update: updateMock,
    };

    mockCreateServerSupabaseClient.mockResolvedValueOnce({
      from: vi.fn(() => leaveTableChain),
      rpc: rpcMock,
    });
    mockDecideLeaveRequest.mockResolvedValueOnce({
      id: LEAVE_ID,
      status: "approved",
    });

    const leaveCtx = makeCtx(["attendance.approve", "attendance.view_all"]);
    const decidedLeave = await decideApprovalRequest(leaveCtx, {
      id: APPROVAL_ID,
      decision: "approved",
      decisionNote: "Approved",
    });

    expect(mockDecideLeaveRequest).toHaveBeenCalledWith(leaveCtx, {
      leaveRequestId: LEAVE_ID,
      decision: "approved",
      decisionNote: "Approved",
    });
    expect(updateMock).not.toHaveBeenCalled();
    expect(decidedLeave.status).toBe("approved");

    // 2. attendance_regularization -> RPC decide_attendance_regularization
    const regRow = {
      ...leaveApprovalRow,
      request_type: "attendance_regularization",
      entity_type: "attendance_day",
      entity_id: CHECKPOINT_ID,
    };
    const regUpdated = {
      ...regRow,
      status: "rejected",
      approver_id: EMPLOYEE_ID,
      decision_note: "No log",
    };

    const regTableChain = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({ data: regRow, error: null }),
      update: updateMock,
    };
    rpcMock.mockResolvedValueOnce({ data: regUpdated, error: null });

    mockCreateServerSupabaseClient.mockResolvedValueOnce({
      from: vi.fn(() => regTableChain),
      rpc: rpcMock,
    });

    const decidedReg = await decideApprovalRequest(leaveCtx, {
      id: APPROVAL_ID,
      decision: "rejected",
      decisionNote: "No log",
    });

    expect(rpcMock).toHaveBeenCalledWith("decide_attendance_regularization", {
      p_approval_request_id: APPROVAL_ID,
      p_decision: "rejected",
      p_decision_note: "No log",
    });
    expect(updateMock).not.toHaveBeenCalled();
    expect(decidedReg.status).toBe("rejected");
  });
});
