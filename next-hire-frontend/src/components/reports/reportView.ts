import type { StatCardData } from "@/components/shared/StatCard";
import { formatDay, formatMonth } from "@/lib/format";
import type { ReportBar, ReportPeriod } from "@/services/reportService";

export const PERIODS: { value: ReportPeriod; label: string; before: string }[] = [
  { value: "week", label: "Last 7 Days", before: "the 7 days before" },
  { value: "month", label: "Last 30 Days", before: "the 30 days before" },
  { value: "quarter", label: "Last 13 Weeks", before: "the 13 weeks before" },
  { value: "year", label: "Last 12 Months", before: "the year before" },
];

/** What stands under a bar: "Dec 26" for a day or the start of a week, "Dec" for a month. */
export const shortDay = (day: string, period: ReportPeriod) =>
  (period === "year" ? formatMonth(day) : formatDay(day)).replace(/,? \d{4}$/, "");

export const barTitle = ({ day }: Pick<ReportBar, "day">, period: ReportPeriod) => {
  if (period === "year") return formatMonth(day);
  return period === "quarter" ? `Week from ${formatDay(day)}` : formatDay(day);
};

/** "29.8%", or a dash when there is nothing to take a share of. */
export const formatPercent = (value: number | null) => (value === null ? "—" : `${Math.round(value * 10) / 10}%`);

const round = (value: number) => Math.round(value * 10) / 10;

/** "+3 vs the 30 days before". Nothing when there is nothing to compare with. */
export const changeOf = (
  now: number | null,
  before: number | null,
  { unit = "", lessIsGood = false }: { unit?: string; lessIsGood?: boolean } = {},
): Pick<StatCardData, "hint" | "hintTone"> => {
  if (now === null || before === null) return {};
  const change = round(now - before);
  if (change === 0) return { hint: "No change", hintTone: "neutral" };
  return {
    hint: `${change > 0 ? "+" : ""}${change.toLocaleString("en-US")}${unit}`,
    hintTone: change > 0 !== lessIsGood ? "good" : "bad",
  };
};

/** How far a monthly goal is reached. Only the last 30 days can be held against it. */
export const goalOf = (value: number, goal: number | undefined, period: ReportPeriod, label = String(goal)) =>
  goal && period === "month" ? { value: (value / goal) * 100, label: `Goal: ${label}` } : undefined;
