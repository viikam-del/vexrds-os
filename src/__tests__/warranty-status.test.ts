import { describe, expect, it } from "vitest";
import { getWarrantyStatus } from "@/modules/catalog/schemas";

describe("Machine warranty status calculation", () => {
  const now = new Date("2026-12-12T10:00:00.000Z");

  it("returns not_recorded when warrantyEndDate is null or empty", () => {
    expect(getWarrantyStatus(null, now)).toEqual({
      status: "not_recorded",
      daysRemaining: null,
    });
    expect(getWarrantyStatus("", now)).toEqual({
      status: "not_recorded",
      daysRemaining: null,
    });
  });

  it("returns expired when warranty end date is in the past", () => {
    const res = getWarrantyStatus("2026-12-01", now);
    expect(res.status).toBe("expired");
    expect(res.daysRemaining).toBeLessThan(0);
  });

  it("returns expiring_soon when 0 to 30 days remain", () => {
    const res = getWarrantyStatus("2026-12-28", now);
    expect(res.status).toBe("expiring_soon");
    expect(res.daysRemaining).toBeGreaterThanOrEqual(0);
    expect(res.daysRemaining).toBeLessThanOrEqual(30);
  });

  it("returns active when more than 30 days remain", () => {
    const res = getWarrantyStatus("2027-06-15", now);
    expect(res.status).toBe("active");
    expect(res.daysRemaining).toBeGreaterThan(30);
  });
});
