import type { StatCardData } from "@/components/shared/StatCard";
import { formatDay, formatMonth } from "@/lib/format";
import type { Report, ReportBar, ReportPeriod } from "@/services/reportService";

export const PERIODS: { value: ReportPeriod; label: string }[] = [
  { value: "week", label: "Last 7 Days" },
  { value: "month", label: "Last 30 Days" },
  { value: "quarter", label: "Last 13 Weeks" },
  { value: "year", label: "Last 12 Months" },
  { value: "custom", label: "Custom Dates" },
];

/** What the numbers of a period are compared with. */
export const beforeOf = ({ from, to }: Pick<Report, "from" | "to">, period: ReportPeriod) => {
  if (period === "quarter") return "the 13 weeks before";
  if (period === "year") return "the year before";
  const days = Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1;
  return days === 1 ? "the day before" : `the ${days} days before`;
};

/** What stands under a bar: "Dec 26" for a day or the start of a week, "Dec" for a month. */
export const shortDay = (day: string, { step, series }: Pick<Report, "step" | "series">) => {
  if (step !== "month") return formatDay(day).replace(/, \d{4}$/, "");
  // Beyond a year, a month alone could be any of them.
  return series.length > 12 ? formatMonth(day) : formatMonth(day).replace(/ \d{4}$/, "");
};

export const barTitle = ({ day }: Pick<ReportBar, "day">, { step }: Pick<Report, "step">) => {
  if (step === "month") return formatMonth(day);
  return step === "week" ? `Week from ${formatDay(day)}` : formatDay(day);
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

/** How far a goal is reached. */
export const goalOf = (value: number, goal: number | undefined, label = String(goal)) =>
  goal ? { value: (value / goal) * 100, label: `Goal: ${label}` } : undefined;
