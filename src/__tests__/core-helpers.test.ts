import { describe, expect, it } from "vitest";
import { httpStatusForErrorCode } from "@/core/errors/app-error";
import {
  formatCurrency,
  getDateKeyInTimeZone,
  getDayBoundsInTimeZone,
} from "@/lib/utils";

describe("httpStatusForErrorCode", () => {
  it("maps typed AppError codes to canonical HTTP statuses", () => {
    expect(httpStatusForErrorCode("VALIDATION_ERROR")).toBe(400);
    expect(httpStatusForErrorCode("UNAUTHORIZED")).toBe(401);
    expect(httpStatusForErrorCode("FORBIDDEN")).toBe(403);
    expect(httpStatusForErrorCode("NOT_FOUND")).toBe(404);
    expect(httpStatusForErrorCode("DUPLICATE_FOUND")).toBe(409);
    expect(httpStatusForErrorCode("SCHEDULE_CONFLICT")).toBe(409);
    expect(httpStatusForErrorCode("INTERNAL_ERROR")).toBe(500);
    expect(httpStatusForErrorCode(undefined)).toBe(500);
  });
});

describe("getDayBoundsInTimeZone", () => {
  it("computes IST midnight bounds accurately independent of server timezone", () => {
    // 2026-12-21T20:00:00Z is 2026-12-22 01:30:00 in Asia/Kolkata (+05:30)
    const ref = new Date("2026-12-21T20:00:00.000Z");
    const bounds = getDayBoundsInTimeZone("Asia/Kolkata", ref);
    expect(bounds.dayStartIso).toBe("2026-12-21T18:30:00.000Z");
    expect(bounds.dayEndIso).toBe("2026-12-22T18:29:59.999Z");
  });
});

describe("getDateKeyInTimeZone", () => {
  it("formats YYYY-MM-DD in target timezone and rejects invalid dates", () => {
    expect(getDateKeyInTimeZone("2026-12-21T20:00:00.000Z", "Asia/Kolkata")).toBe(
      "2026-12-22"
    );
    expect(getDateKeyInTimeZone("2026-12-21T20:00:00.000Z", "UTC")).toBe(
      "2026-12-21"
    );
    expect(getDateKeyInTimeZone("not-a-date")).toBe("");
  });
});

describe("formatCurrency", () => {
  it("formats INR cleanly and falls back safely for invalid currency or NaN", () => {
    expect(formatCurrency(125000, "INR")).toContain("1,25,000");
    expect(formatCurrency("bad", "INR")).toBe("INR 0");
    expect(formatCurrency(1500, "INVALID_CCY")).toBe("INVALID_CCY 1,500");
  });
});
