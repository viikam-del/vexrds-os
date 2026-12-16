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
