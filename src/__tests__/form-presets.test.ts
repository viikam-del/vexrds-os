import { describe, expect, it } from "vitest";
import {
  addMinutesToTimeString,
  addYearsMinusOneDay,
  getRelativeDatePreset,
} from "@/lib/form-presets";

describe("form-presets helpers", () => {
  it("adds minutes to HH:mm time strings safely and clamps before midnight", () => {
    expect(addMinutesToTimeString("10:00", 90)).toBe("11:30");
    expect(addMinutesToTimeString("22:30", 240)).toBe("23:45");
  });

  it("computes standard 1-year warranty/AMC end date inclusive", () => {
    expect(addYearsMinusOneDay("2026-04-01", 1)).toBe("2027-03-31");
    expect(addYearsMinusOneDay("", 1)).toBe("");
  });

  it("produces valid date and datetime-local strings for relative presets", () => {
    const preset = getRelativeDatePreset(1, 11, 30);
    expect(preset.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(preset.dateTime).toMatch(/^\d{4}-\d{2}-\d{2}T11:30$/);
  });
});
