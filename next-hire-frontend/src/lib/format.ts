import { toShownSalary } from "@/lib/salary";
import type { SalaryPeriod } from "@/services/recruiterService";

type DateInput = string | Date | null | undefined;

const toDate = (value: DateInput): Date | null => {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

/** "Jun 12, 2024" for a moment in time, and "—" when there is none. */
export const formatDate = (value: DateInput): string =>
  toDate(value)?.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" }) ?? "—";

// Due dates and start dates mean a calendar day, not a moment in time. These
// keep the day the person picked, whatever time zone they or others are in.

/** "Jun 12, 2024" for a stored calendar day, and "—" when there is none. */
export const formatDay = (value?: string | null): string => {
  const day = parseDay(value);
  return day ? formatDate(day) : "—";
};

/** "2024-06-12" for the day picked in a calendar, ready to send to the server. */
export const toDayValue = (date: Date): string =>
  [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((part) => String(part).padStart(2, "0")).join("-");

/** A stored calendar day as a Date, for showing it in a calendar. */
export const parseDay = (value?: string | null): Date | undefined => {
  if (!value) return undefined;
  const [year, month, day] = value.slice(0, 10).split("-").map(Number);
  return new Date(year, month - 1, day);
};

export const startOfToday = (): Date => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return today;
};

/** The moment picked with a date box ("2025-01-05") and a time box ("14:30"), in the person's own time zone. */
export const toMoment = (day: string, time: string): Date => new Date(`${day}T${time}`);

/** The "HH:mm" a time box needs. */
export const toTimeValue = (date: Date): string =>
  [date.getHours(), date.getMinutes()].map((part) => String(part).padStart(2, "0")).join(":");

/** "Jun 12, 2024, 03:45 PM", and "—" when there is none. */
export const formatDateTime = (value: DateInput): string =>
  toDate(value)?.toLocaleString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }) ?? "—";

/** "Mar 2024", for periods where the day doesn't matter. */
export const formatMonth = (value: DateInput): string =>
  toDate(value)?.toLocaleDateString("en-US", { year: "numeric", month: "short", timeZone: "UTC" }) ?? "—";

/** "03:45 PM" */
export const formatTime = (value: DateInput): string =>
  toDate(value)?.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" }) ?? "—";

const TIME_UNITS: [name: string, seconds: number][] = [
  ["month", 30 * 24 * 3600],
  ["week", 7 * 24 * 3600],
  ["day", 24 * 3600],
  ["hour", 3600],
  ["minute", 60],
];

/** "3 days ago". After a year it gives the date instead. */
export const formatTimeAgo = (value: DateInput): string => {
  const date = toDate(value);
  if (!date) return "—";
  const seconds = (Date.now() - date.getTime()) / 1000;
  if (seconds > 365 * 24 * 3600) return formatDate(date);
  const unit = TIME_UNITS.find(([, length]) => seconds >= length);
  if (!unit) return "Just now";
  const amount = Math.floor(seconds / unit[1]);
  return `${amount} ${unit[0]}${amount === 1 ? "" : "s"} ago`;
};

/** Rupees are written in lakh and crore: "₹18,00,000", "₹18L". */
const moneyLocale = (currency: string) => (currency === "INR" ? "en-IN" : "en-US");

// "$120,000" - the full (non-compact) currency formatter shared by
// formatSalary()/formatSalaryRange() across services.
export const formatCurrency = (amount: number, currency: string = "USD"): string =>
  new Intl.NumberFormat(moneyLocale(currency), {
    style: "currency",
    currency,
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);

/** "$1,240", "$12.40", "$0.0009": as exact as the amount needs. */
export const formatExactCurrency = (amount: number, currency: string = "USD"): string => {
  const isTiny = amount !== 0 && Math.abs(amount) < 0.01;
  const digits = Math.abs(amount) >= 100 || Number.isInteger(Number(amount.toFixed(2))) ? 0 : 2;
  return new Intl.NumberFormat(moneyLocale(currency), {
    style: "currency",
    currency,
    ...(isTiny ? { maximumSignificantDigits: 1 } : { minimumFractionDigits: digits, maximumFractionDigits: digits }),
  }).format(amount);
};

interface Salary {
  salary_min?: number | string | null;
  salary_max?: number | string | null;
  salary_currency?: string;
  /** How the job names its pay. The amounts are for a year all the same. */
  salary_period?: SalaryPeriod;
}

/** "$7,500 - $10,000 per month", "From $90,000 per year" or "Up to $120,000 per year". */
export const formatSalary = ({
  salary_min,
  salary_max,
  salary_currency = "USD",
  salary_period = "year",
}: Salary): string => {
  const [low, high] = [salary_min, salary_max].map((yearly) => toShownSalary(yearly, salary_period) ?? 0);
  const amount = (one: number) => formatCurrency(one, salary_currency);
  if (!low && !high) return "Salary not specified";
  const range =
    low && high ? `${amount(low)} - ${amount(high)}` : low ? `From ${amount(low)}` : `Up to ${amount(high)}`;
  return `${range} per ${salary_period}`;
};

// Compact currency, e.g. 120000 -> "$120K", 1500000 -> "$1.5M", 95 -> "$95".
export const formatCompactCurrency = (amount?: number | string | null, currency: string = "USD"): string | null => {
  if (amount === undefined || amount === null || amount === "") return null;
  const numeric = typeof amount === "string" ? Number(amount) : amount;
  if (!Number.isFinite(numeric)) return null;

  return new Intl.NumberFormat(moneyLocale(currency), {
    style: "currency",
    currency,
    notation: "compact",
    minimumFractionDigits: 0,
    maximumFractionDigits: 1,
  }).format(numeric);
};

/** The number people know a record by, e.g. "JOB-2026-006"; for records without one, their id. */
export const formatRecordNumber = (number?: string | null, id?: string | number | null): string =>
  number || (id ? `#${id}` : "—");

/** "Priya Shah" from a record with a first and last name. */
export const formatFullName = (person?: { first_name?: string | null; last_name?: string | null } | null): string =>
  [person?.first_name, person?.last_name].filter(Boolean).join(" ");

/** "PS" for "Priya Shah", for use in an avatar. */
export const getInitials = (name?: string | null): string =>
  (name ?? "")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0))
    .join("")
    .toUpperCase() || "?";

// Resolves a User record (optionally with an included Recruiter profile)
// to a human display name, falling back to their email.
interface PersonRecord {
  email?: string | null;
  recruiterProfile?: { first_name?: string | null; last_name?: string | null } | null;
}
export const formatPersonName = (person?: PersonRecord | null): string | null => {
  if (!person) return null;
  return formatFullName(person.recruiterProfile) || person.email || null;
};

// A min-max range on one line, e.g. "$120K - $150K" or "$95/hr - $130/hr".
// Works with one bound too, and is empty without any.
export const formatCompactRange = (
  min?: number | string | null,
  max?: number | string | null,
  options: { suffix?: string; currency?: string } = {},
): string => {
  const { suffix = "", currency = "USD" } = options;
  const minFormatted = formatCompactCurrency(min, currency);
  const maxFormatted = formatCompactCurrency(max, currency);

  if (minFormatted && maxFormatted) {
    return `${minFormatted}${suffix} - ${maxFormatted}${suffix}`;
  }
  if (minFormatted) return `${minFormatted}${suffix}+`;
  if (maxFormatted) return `Up to ${maxFormatted}${suffix}`;
  return "";
};

interface JobPay extends Salary {
  job_type?: string;
  bill_rate_min?: number | null;
  bill_rate_max?: number | null;
}

/** What a job pays: an hourly bill rate for contracts, "$7.5K/mo - $10K/mo" or a yearly salary for the rest. */
export const formatPay = (job: JobPay): string => {
  const { salary_currency: currency, salary_period: period = "year" } = job;
  if (job.job_type === "contract" && (job.bill_rate_min || job.bill_rate_max)) {
    return formatCompactRange(job.bill_rate_min, job.bill_rate_max, { suffix: "/hr", currency });
  }
  const [low, high] = [job.salary_min, job.salary_max].map((yearly) => toShownSalary(yearly, period));
  return formatCompactRange(low, high, { suffix: period === "month" ? "/mo" : "/yr", currency });
};

/** "3-5 years", "3+ years" or "Up to 5 years"; empty when unknown. */
export const formatExperienceRange = (min?: number | null, max?: number | null): string => {
  if (min && max) return min === max ? `${min} years` : `${min}-${max} years`;
  if (min) return `${min}+ years`;
  return max ? `Up to ${max} years` : "";
};

export const formatYears = (years?: number | null): string =>
  years === null || years === undefined ? "" : formatCount(Number(years), "year");

/** "45 min", "1h" or "1h 30m". */
export const formatDuration = (minutes: number): string => {
  const [hours, rest] = [Math.floor(minutes / 60), minutes % 60];
  if (!hours) return `${rest} min`;
  return rest ? `${hours}h ${rest}m` : `${hours}h`;
};

/** "340 KB", "2.4 MB" */
export const formatFileSize = (bytes?: number | null): string => {
  if (!bytes) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
};

/** "after 2 days" -> "After 2 days". */
export const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** A number with its noun: "1 application", "2 applications". */
export const formatCount = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`;

const LONGER: [unit: string, ms: number][] = [
  ["day", 86_400_000],
  ["hour", 3_600_000],
  ["minute", 60_000],
];

/** How long something took: "0.4 s", "12 s", "3 minutes", "2 days". */
export const formatElapsed = (ms?: number | null): string | null => {
  if (ms === null || ms === undefined) return null;
  const [unit, size] = LONGER.find(([, least]) => ms >= least) ?? [];
  if (unit && size) return formatCount(Math.round(ms / size), unit);
  if (ms < 50) return "< 0.1 s";
  const seconds = ms / 1000;
  return `${seconds < 10 ? seconds.toFixed(1) : Math.round(seconds)} s`;
};
