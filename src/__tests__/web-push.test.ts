import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const {
  mockSendNotification,
  mockSetVapidDetails,
  mockCreateAdminClient,
  mockCreateServerClient,
  mockRequireActionAuth,
} = vi.hoisted(() => ({
  mockSendNotification: vi.fn(),
  mockSetVapidDetails: vi.fn(),
  mockCreateAdminClient: vi.fn(),
  mockCreateServerClient: vi.fn(),
  mockRequireActionAuth: vi.fn(),
}));

vi.mock("web-push", () => ({
  sendNotification: mockSendNotification,
  setVapidDetails: mockSetVapidDetails,
  default: {
    sendNotification: mockSendNotification,
    setVapidDetails: mockSetVapidDetails,
  },
}));

vi.mock("@/core/db/server", () => ({
  createAdminSupabaseClient: mockCreateAdminClient,
  createServerSupabaseClient: mockCreateServerClient,
}));

vi.mock("@/core/auth/context", () => ({
  requireActionAuthContext: mockRequireActionAuth,
}));

import {
  dispatchWebPushForNotifications,
  isWebPushConfigured,
  normalizePushActionUrl,
} from "@/core/notifications/push-service";
import { DELETE, GET, PATCH, POST } from "@/app/api/notifications/push/route";

describe("web push notification helpers", () => {
  const prevPub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const prevPriv = process.env.VAPID_PRIVATE_KEY;

  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    delete process.env.VAPID_PRIVATE_KEY;
  });

  afterEach(() => {
    if (prevPub !== undefined) process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = prevPub;
    else delete process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    if (prevPriv !== undefined) process.env.VAPID_PRIVATE_KEY = prevPriv;
    else delete process.env.VAPID_PRIVATE_KEY;
  });

  it("sanitizes notification click URLs to same-origin relative paths", () => {
    expect(normalizePushActionUrl("/service/tickets?id=1")).toBe("/service/tickets?id=1");
    expect(normalizePushActionUrl("https://evil.example/phish")).toBe("/");
    expect(normalizePushActionUrl("//evil.example")).toBe("/");
    expect(normalizePushActionUrl("/\\evil.example")).toBe("/");
    expect(normalizePushActionUrl("")).toBe("/");
    expect(normalizePushActionUrl(null)).toBe("/");
  });

  it("returns early without failing when VAPID env vars are unset", async () => {
    expect(isWebPushConfigured()).toEqual({ configured: false, publicKey: null });
    const res = await dispatchWebPushForNotifications([
      {
        companyId: "comp-1",
        recipientEmployeeId: "emp-1",
        type: "ticket_assigned",
        title: "Ticket Assigned",
        body: "Urgent service call",
      },
    ]);
    expect(res).toEqual({ attempted: 0, sent: 0, removed: 0 });
    expect(mockSendNotification).not.toHaveBeenCalled();
  });

  it("dispatches push notifications and prunes 410 expired subscriptions", async () => {
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = "pub-test-key";
    process.env.VAPID_PRIVATE_KEY = "priv-test-key";

    const mockDeleteIn = vi.fn().mockResolvedValue({ error: null });
    const mockUpdateIn = vi.fn().mockResolvedValue({ error: null });

    mockCreateAdminClient.mockReturnValue({
      from: (table: string) => {
        if (table !== "push_subscriptions") throw new Error(`Unexpected table ${table}`);
        return {
          select: () => ({
            in: vi.fn().mockResolvedValue({
              data: [
                {
                  id: "sub-ok",
                  company_id: "comp-1",
                  employee_id: "emp-1",
                  endpoint: "https://push.example/ok",
                  p256dh: "p256dh-ok",
                  auth: "auth-ok",
                },
                {
                  id: "sub-gone",
                  company_id: "comp-1",
                  employee_id: "emp-1",
                  endpoint: "https://push.example/gone",
                  p256dh: "p256dh-gone",
                  auth: "auth-gone",
                },
              ],
              error: null,
            }),
          }),
          delete: () => ({ in: mockDeleteIn }),
          update: () => ({ in: mockUpdateIn }),
        };
      },
    });

    mockSendNotification
      .mockResolvedValueOnce({ statusCode: 201 })
      .mockRejectedValueOnce({ statusCode: 410 });

    const res = await dispatchWebPushForNotifications([
      {
        companyId: "comp-1",
        recipientEmployeeId: "emp-1",
        type: "leave_approved",
        title: "Leave Approved",
        body: "Your 1-day leave was approved.",
        entityId: "leave-1",
        actionUrl: "/attendance",
      },
    ]);

    expect(mockSetVapidDetails).toHaveBeenCalledTimes(1);
    expect(mockSendNotification).toHaveBeenCalledTimes(2);
    expect(res).toEqual({ attempted: 2, sent: 1, removed: 1 });
    expect(mockDeleteIn).toHaveBeenCalledWith("id", ["sub-gone"]);
    expect(mockUpdateIn).toHaveBeenCalledWith("id", ["sub-ok"]);
  });
});

describe("/api/notifications/push route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = "pub-test-key";
    process.env.VAPID_PRIVATE_KEY = "priv-test-key";
    mockRequireActionAuth.mockResolvedValue({
      company: { id: "comp-1", name: "VEXRDS" },
      employee: { id: "emp-1" },
    });
  });

  it("rejects non-HTTPS subscription endpoints on POST", async () => {
    const req = new NextRequest("http://localhost/api/notifications/push", {
      method: "POST",
      body: JSON.stringify({
        endpoint: "http://insecure.example/sub",
        keys: { p256dh: "1234567890123456", auth: "12345678" },
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it("saves valid push subscription on POST and checks status on GET", async () => {
    const mockUpsertSingle = vi.fn().mockResolvedValue({
      data: {
        id: "sub-1",
        company_id: "comp-1",
        employee_id: "emp-1",
        endpoint: "https://fcm.googleapis.com/fcm/send/abc",
        p256dh: "BOr...p256dh-key-material",
        auth: "auth-secret-123",
      },
      error: null,
    });
    const mockSelectEqEmployee = vi.fn().mockResolvedValue({
      data: [{ id: "sub-1", endpoint: "https://fcm.googleapis.com/fcm/send/abc" }],
      error: null,
    });
    const mockDeleteEqEndpoint = vi.fn().mockResolvedValue({ error: null });

    mockCreateServerClient.mockResolvedValue({
      from: () => ({
        upsert: () => ({ select: () => ({ single: mockUpsertSingle }) }),
        select: () => ({
          eq: () => ({ eq: mockSelectEqEmployee }),
        }),
        delete: () => ({
          eq: () => ({
            eq: () => ({ eq: mockDeleteEqEndpoint }),
          }),
        }),
      }),
    });

    const postReq = new NextRequest("http://localhost/api/notifications/push", {
      method: "POST",
      body: JSON.stringify({
        endpoint: "https://fcm.googleapis.com/fcm/send/abc",
        keys: {
          p256dh: "BOr-test-p256dh-key-material",
          auth: "auth-secret-123",
        },
      }),
    });
    const postRes = await POST(postReq);
    expect(postRes.status).toBe(200);
    const postJson = await postRes.json();
    expect(postJson).toMatchObject({
      ok: true,
      configured: true,
      deviceCount: 1,
      endpointRegistered: true,
    });

    const getReq = new NextRequest(
      "http://localhost/api/notifications/push?endpoint=https%3A%2F%2Ffcm.googleapis.com%2Ffcm%2Fsend%2Fabc"
    );
    const getRes = await GET(getReq);
    expect(getRes.status).toBe(200);
    const getJson = await getRes.json();
    expect(getJson.endpointRegistered).toBe(true);

    const delReq = new NextRequest("http://localhost/api/notifications/push", {
      method: "DELETE",
      body: JSON.stringify({
        endpoint: "https://fcm.googleapis.com/fcm/send/abc",
      }),
    });
    const delRes = await DELETE(delReq);
    expect(delRes.status).toBe(200);
    expect(mockDeleteEqEndpoint).toHaveBeenCalledTimes(1);

    mockCreateAdminClient.mockReturnValue({
      from: () => ({
        select: () => ({
          in: vi.fn().mockResolvedValue({
            data: [
              {
                id: "sub-1",
                company_id: "comp-1",
                employee_id: "emp-1",
                endpoint: "https://fcm.googleapis.com/fcm/send/abc",
                p256dh: "BOr-test-p256dh-key-material",
                auth: "auth-secret-123",
              },
            ],
            error: null,
          }),
        }),
        delete: () => ({ in: vi.fn().mockResolvedValue({ error: null }) }),
        update: () => ({ in: vi.fn().mockResolvedValue({ error: null }) }),
      }),
    });
    mockSendNotification.mockResolvedValueOnce({ statusCode: 201 });

    const patchRes = await PATCH();
    expect(patchRes.status).toBe(200);
    const patchJson = await patchRes.json();
    expect(patchJson).toMatchObject({ ok: true, attempted: 1, sent: 1 });
  });
});
