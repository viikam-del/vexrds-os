import { describe, expect, it } from "vitest";
import {
  findPotentialDuplicateMatches,
  type ExistingCustomerRecord,
} from "@/modules/customers/duplicate-check";

const EXISTING: ExistingCustomerRecord[] = [
  {
    id: "11111111-1111-1111-1111-111111111111",
    customer_code: "CUST-0001",
    business_name: "Apex Digital Prints Pvt. Ltd.",
    primary_phone: "+91 98200 12345",
    primary_email: "info@apexdigital.in",
    status: "active",
    contactPhones: ["9820099999"],
    contactEmails: ["ops@apexdigital.in"],
  },
];

describe("findPotentialDuplicateMatches", () => {
  it("detects normalized business name matches ignoring legal suffixes", () => {
    const matches = findPotentialDuplicateMatches(
      { businessName: "Apex Digital Prints Private Limited" },
      EXISTING
    );
    expect(matches).toHaveLength(1);
    expect(matches[0].reasons).toContain("exact_name");
    expect(matches[0].confidence).toBe("high");
  });

  it("detects phone matches across primary and child contact numbers", () => {
    const matches = findPotentialDuplicateMatches(
      {
        businessName: "Different Trading Name",
        primaryPhone: "09820099999",
      },
      EXISTING
    );
    expect(matches).toHaveLength(1);
    expect(matches[0].reasons).toContain("phone");
  });

  it("detects case-insensitive email matches", () => {
    const matches = findPotentialDuplicateMatches(
      {
        businessName: "Unrelated Name",
        primaryEmail: "OPS@APEXDIGITAL.IN",
      },
      EXISTING
    );
    expect(matches).toHaveLength(1);
    expect(matches[0].reasons).toContain("email");
  });

  it("returns empty list for genuinely distinct customers", () => {
    const matches = findPotentialDuplicateMatches(
      {
        businessName: "Zenith Packaging Solutions",
        primaryPhone: "9811122233",
        primaryEmail: "hello@zenithpack.com",
      },
      EXISTING
    );
    expect(matches).toHaveLength(0);
  });
});
