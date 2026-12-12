import { describe, expect, it } from "vitest";
import { computePredictiveMaintenance } from "@/modules/intelligence/predictive";

describe("Predictive Maintenance scoring engine", () => {
  const now = new Date("2026-12-12T10:00:00.000Z");

  it("identifies critical repeat-breakdown assets and preventive maintenance intervals", () => {
    const assessments = computePredictiveMaintenance({
      now,
      machines: [
        {
          id: "m-crit",
          machine_code: "MCH-2026-0001",
          model_name: "TX-600 DTF",
          brand: "VEXRDS",
          serial_number: "SN-CRIT-01",
          customer_id: "c1",
          customer_name: "ColorMax Prints",
          installation_date: "2025-05-01",
          warranty_end_date: "2026-12-25",
          operational_status: "under_repair",
        },
        {
          id: "m-healthy",
          machine_code: "MCH-2026-0002",
          model_name: "UV-2513",
          brand: "VEXRDS",
          serial_number: "SN-OK-02",
          customer_id: "c2",
          customer_name: "Bright Signs",
          installation_date: "2026-11-01",
          warranty_end_date: "2027-11-01",
          operational_status: "active",
        },
      ],
      tickets: [
        {
          id: "t1",
          machine_id: "m-crit",
          machine_serial_snapshot: "SN-CRIT-01",
          service_category_code: "breakdown",
          status_code: "in_progress",
          priority: "urgent",
          reported_at: "2026-12-10T08:00:00.000Z",
        },
        {
          id: "t2",
          machine_id: "m-crit",
          machine_serial_snapshot: "SN-CRIT-01",
          service_category_code: "repair",
          status_code: "resolved",
          priority: "high",
          reported_at: "2026-11-15T08:00:00.000Z",
        },
      ],
      visits: [
        {
          id: "v1",
          ticket_id: "t2",
          visit_status: "completed",
          service_end_at: "2026-06-01T10:00:00.000Z",
          parts_count: 3,
        },
      ],
    });

    expect(assessments[0].machineId).toBe("m-crit");
    expect(assessments[0].riskLevel).toBe("critical");
    expect(assessments[0].breakdownsLast60d).toBe(2);
    expect(assessments[0].riskScore).toBeGreaterThanOrEqual(70);
    expect(assessments[1].machineId).toBe("m-healthy");
    expect(assessments[1].riskLevel).toBe("low");
  });
});
