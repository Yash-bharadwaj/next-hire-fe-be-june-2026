import { apiClient } from "@/lib/api";
import { hereAndNow } from "@/lib/here";
import type { RecruiterGoals } from "./recruiterService";

export type ReportPeriod = "week" | "month" | "quarter" | "year" | "custom";

export interface ReportQuery {
  period: ReportPeriod;
  /** The first and the last day, for a custom period. */
  from?: string;
  to?: string;
  client?: string;
  recruiter?: string;
  job_type?: string;
}

interface Option {
  value: string;
  label: string;
}

/** Money by currency, because amounts in two currencies can't be added up. */
export type Amounts = Record<string, number>;

export interface ReportTotals {
  applications: number;
  outcomes: ReportOutcomes;
  interviews: number;
  placements: number;
  /** Percent of the applications of this period. Null without applications. */
  interview_rate: number | null;
  placement_rate: number | null;
  days_to_fill: number | null;
  response_hours: number | null;
}

/** Where the applications of a period stand today. */
export type ReportOutcomes = Record<"in_progress" | "hired" | "rejected" | "withdrawn", number>;

export interface ReportMoney {
  placements: number;
  revenue: number;
  previous_revenue: number;
  /** Placements whose commission nobody entered yet. */
  without_commission: number;
  average_commission: number | null;
  average_margin: number | null;
  average_salary: number | null;
}

interface ReportRow {
  name: string;
  active_jobs: number;
  applications: number;
  placements: number;
  revenue: Amounts;
}

export interface ReportClient extends ReportRow {
  /** Null for a company that isn't a business partner yet. */
  id: string | null;
  industry: string;
}

export interface ReportIndustry extends ReportRow {
  clients: number;
}

/** One day, week or month of the charts. */
export interface ReportBar {
  day: string;
  applications: number;
  rejected: number;
  withdrawn: number;
  interviews: number;
  placements: number;
  revenue: Amounts;
}

export interface Report {
  from: string;
  to: string;
  /** What one bar of the charts stands for. */
  step: "day" | "week" | "month";
  totals: ReportTotals;
  previous: ReportTotals;
  /** The most used one first. */
  currencies: string[];
  money: Record<string, ReportMoney>;
  series: ReportBar[];
  clients: ReportClient[];
  client_totals: { active: number; hired: number; came_back: number };
  industries: ReportIndustry[];
  goals: RecruiterGoals;
  /** What it can be narrowed to. */
  choices: { clients: Option[]; recruiters: Option[]; job_types: string[] };
}

export const reportService = {
  get: async (query: ReportQuery) =>
    (await apiClient.get<{ report: Report }>("/dashboard/report", { ...query, ...hereAndNow() })).data.data!.report,
};
