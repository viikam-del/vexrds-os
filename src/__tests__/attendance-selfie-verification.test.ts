import { describe, expect, it } from "vitest";
import { parseSelfieVerificationResponse } from "@/modules/attendance/selfie-verification";

describe("parseSelfieVerificationResponse", () => {
  it("parses valid verified and mismatch JSON payloads cleanly including fenced blocks", () => {
    const verified = parseSelfieVerificationResponse(
      '```json\n{"same_person": true, "status": "verified", "score": 0.94126, "reason": "Clear match with reference portrait"}\n```'
    );
    expect(verified).toEqual({
      verdict: "verified",
      score: 0.9413,
      reason: "Clear match with reference portrait",
    });

    const mismatch = parseSelfieVerificationResponse(
      '{"same_person": false, "status": "mismatch", "score": 0.18, "reason": "Different individual detected"}'
    );
    expect(mismatch).toEqual({
      verdict: "mismatch",
      score: 0.18,
      reason: "Different individual detected",
    });
  });

  it("downgrades low-confidence verified claims and treats unreadable faces or malformed outputs as failed", () => {
    const lowConf = parseSelfieVerificationResponse(
      '{"same_person": true, "status": "verified", "score": 0.42, "reason": "Low similarity"}'
    );
    expect(lowConf.verdict).toBe("mismatch");
    expect(lowConf.score).toBe(0.42);

    const unusable = parseSelfieVerificationResponse(
      '{"same_person": false, "status": "failed", "score": 0, "reason": "Face obscured in dark frame"}'
    );
    expect(unusable).toEqual({
      verdict: "failed",
      score: null,
      reason: "Face obscured in dark frame",
    });

    const garbage = parseSelfieVerificationResponse("not valid json");
    expect(garbage.verdict).toBe("failed");
    expect(garbage.score).toBeNull();
  });
});
