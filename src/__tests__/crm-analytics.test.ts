import { describe, expect, it } from "vitest";
import { computeCrmMetrics } from "@/modules/crm/analytics";

describe("computeCrmMetrics", () => {
  it("calculates live CRM KPIs, conversion rate, source breakdown, and employee activity", () => {
    const now = new Date("2026-12-12T12:00:00.000Z");

    const metrics = computeCrmMetrics({
      leads: [
        {
          id: "l1",
          status_code: "new",
          source_code: "website",
          assigned_to: "emp-1",
          created_at: "2026-12-10T10:00:00Z",
        },
        {
          id: "l2",
          status_code: "converted",
          source_code: "referral",
          assigned_to: "emp-1",
          created_at: "2026-12-09T10:00:00Z",
        },
        {
          id: "l3",
          status_code: "contacted",
          source_code: "website",
          assigned_to: "emp-2",
          created_at: "2026-12-11T10:00:00Z",
        },
      ],
      opportunities: [
        {
          id: "o1",
          stage_code: "product_demo",
          estimated_value: 850000,
          owner_id: "emp-1",
          created_at: "2026-12-01T00:00:00Z",
        },
        {
          id: "o2",
          stage_code: "won",
          estimated_value: 1200000,
          owner_id: "emp-1",
          created_at: "2026-12-01T00:00:00Z",
        },
        {
          id: "o3",
          stage_code: "lost",
          estimated_value: 400000,
          owner_id: "emp-2",
          created_at: "2026-12-01T00:00:00Z",
        },
      ],
      followUps: [
        {
          id: "f1",
          status: "pending",
          due_at: "2026-12-12T15:00:00.000Z",
          assigned_to: "emp-1",
        },
        {
          id: "f2",
          status: "pending",
          due_at: "2026-12-11T09:00:00.000Z",
          assigned_to: "emp-2",
        },
      ],
      interactions: [
        { id: "i1", employee_id: "emp-1", occurred_at: "2026-12-12T08:00:00Z" },
      ],
      meetings: [
        {
          id: "m1",
          category_code: "product_demo",
          status: "scheduled",
          start_at: "2026-12-13T10:00:00Z",
          primary_employee_id: "emp-1",
        },
      ],
      now,
    });

    expect(metrics.totalLeads).toBe(3);
    expect(metrics.newLeads).toBe(1);
    expect(metrics.activeOpportunities).toBe(1);
    expect(metrics.pipelineValue).toBe(850000);
    expect(metrics.wonCount).toBe(1);
    expect(metrics.wonValue).toBe(1200000);
    expect(metrics.lostCount).toBe(1);
    expect(metrics.conversionRatePct).toBe(50);
    expect(metrics.followUpsDueToday).toBe(1);
    expect(metrics.overdueFollowUps).toBe(1);
    expect(metrics.meetingsScheduled).toBe(1);
    expect(metrics.sourcePerformance[0]).toEqual({
      sourceCode: "website",
      count: 2,
    });
  });
});
