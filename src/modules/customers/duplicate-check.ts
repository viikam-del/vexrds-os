import { normalizeBusinessName, normalizePhone } from "@/lib/utils";

export interface DuplicateCandidateInput {
  businessName: string;
  primaryPhone?: string | null;
  primaryEmail?: string | null;
}

export interface ExistingCustomerRecord {
  id: string;
  customer_code: string;
  business_name: string;
  primary_phone: string | null;
  primary_email: string | null;
  status: string;
  contactPhones?: string[];
  contactEmails?: string[];
}

export interface DuplicateMatch {
  customerId: string;
  customerCode: string;
  businessName: string;
  status: string;
  reasons: Array<"exact_name" | "similar_name" | "phone" | "email">;
  confidence: "high" | "medium";
}

export function findPotentialDuplicateMatches(
  candidate: DuplicateCandidateInput,
  existingRecords: ExistingCustomerRecord[]
): DuplicateMatch[] {
  const targetName = normalizeBusinessName(candidate.businessName);
  const targetPhone = candidate.primaryPhone
    ? normalizePhone(candidate.primaryPhone)
    : "";
  const targetEmail = candidate.primaryEmail?.trim().toLowerCase() ?? "";

  const matches: DuplicateMatch[] = [];

  for (const existing of existingRecords) {
    const reasons: DuplicateMatch["reasons"] = [];
    const existingName = normalizeBusinessName(existing.business_name);

    if (targetName && existingName) {
      if (targetName === existingName) {
        reasons.push("exact_name");
      } else if (
        targetName.length >= 5 &&
        existingName.length >= 5 &&
        (existingName.includes(targetName) || targetName.includes(existingName))
      ) {
        reasons.push("similar_name");
      }
    }

    if (targetPhone.length >= 7) {
      const phonesToCompare = [
        existing.primary_phone ?? "",
        ...(existing.contactPhones ?? []),
      ]
        .map(normalizePhone)
        .filter((p) => p.length >= 7);

      if (phonesToCompare.includes(targetPhone)) {
        reasons.push("phone");
      }
    }

    if (targetEmail) {
      const emailsToCompare = [
        existing.primary_email ?? "",
        ...(existing.contactEmails ?? []),
      ]
        .map((e) => e.trim().toLowerCase())
        .filter(Boolean);

      if (emailsToCompare.includes(targetEmail)) {
        reasons.push("email");
      }
    }

    if (reasons.length > 0) {
      const isHigh =
        reasons.includes("exact_name") ||
        reasons.includes("phone") ||
        reasons.includes("email");
      matches.push({
        customerId: existing.id,
        customerCode: existing.customer_code,
        businessName: existing.business_name,
        status: existing.status,
        reasons,
        confidence: isHigh ? "high" : "medium",
      });
    }
  }

  return matches.sort((a, b) =>
    a.confidence === b.confidence ? 0 : a.confidence === "high" ? -1 : 1
  );
}
