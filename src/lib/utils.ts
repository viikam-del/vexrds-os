import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatDateTime(
  value: string | Date | null | undefined,
  timeZone = "Asia/Kolkata"
): string {
  if (!value) return "—";
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone,
  }).format(date);
}

export function formatDate(
  value: string | Date | null | undefined,
  timeZone = "Asia/Kolkata"
): string {
  if (!value) return "—";
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeZone,
  }).format(date);
}

export function formatTime(
  value: string | Date | null | undefined,
  timeZone = "Asia/Kolkata"
): string {
  if (!value) return "—";
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone,
  }).format(date);
}

export function formatNumber(
  value: number | string | null | undefined,
  locale = "en-IN"
): string {
  const num = typeof value === "string" ? Number(value) : (value ?? 0);
  if (typeof num !== "number" || Number.isNaN(num)) return "0";
  return new Intl.NumberFormat(locale).format(num);
}

export function getDayBoundsInTimeZone(
  timeZone = "Asia/Kolkata",
  referenceDate = new Date()
): { dayStartIso: string; dayEndIso: string } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(referenceDate);

  const lookup = (type: string) =>
    Number(parts.find((p) => p.type === type)?.value ?? "0");
  const tzYear = lookup("year");
  const tzMonth = lookup("month");
  const tzDay = lookup("day");
  const tzHour = lookup("hour") % 24;
  const tzMin = lookup("minute");
  const tzSec = lookup("second");

  const tzWallUtcMs = Date.UTC(
    tzYear,
    tzMonth - 1,
    tzDay,
    tzHour,
    tzMin,
    tzSec
  );
  const offsetMs = tzWallUtcMs - referenceDate.getTime();
  const startUtcMs = Date.UTC(tzYear, tzMonth - 1, tzDay, 0, 0, 0, 0) - offsetMs;
  const endUtcMs =
    Date.UTC(tzYear, tzMonth - 1, tzDay, 23, 59, 59, 999) - offsetMs;

  return {
    dayStartIso: new Date(startUtcMs).toISOString(),
    dayEndIso: new Date(endUtcMs).toISOString(),
  };
}

export function getInitials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

export function normalizePhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  // Keep last 10 digits for Indian/standard comparison when country prefix varies
  return digits.length > 10 ? digits.slice(-10) : digits;
}

export function normalizeBusinessName(name: string): string {
  return name
    .toLowerCase()
    .replace(/\b(pvt|private|ltd|limited|llp|inc|corp|co|enterprises|industries|india)\b/g, " ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function formatCurrency(
  value: number | string | null | undefined,
  currency = "INR"
): string {
  const num = typeof value === "string" ? Number(value) : (value ?? 0);
  if (typeof num !== "number" || Number.isNaN(num)) return `${currency} 0`;
  try {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency,
      maximumFractionDigits: 0,
    }).format(num);
  } catch {
    return `${currency} ${formatNumber(num)}`;
  }
}

export function getDateKeyInTimeZone(
  value: string | Date,
  timeZone = "Asia/Kolkata"
): string {
  const d = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}
