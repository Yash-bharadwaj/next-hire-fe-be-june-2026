import { formatCurrency, formatPersonName } from "@/lib/format";
import { getStatusLabel } from "@/lib/status";
import type { Placement } from "@/services/placementService";
import type { CsvColumn } from "@/utils/csv";
import type { ReportStat } from "@/utils/exportData";

export const getCandidateName = ({ candidate }: Placement) =>
  [candidate?.first_name, candidate?.last_name].filter(Boolean).join(" ") || "Unknown";

export const formatMoney = (amount: number | string | null | undefined, currency?: string) =>
  Number(amount) ? formatCurrency(Number(amount), currency) : "";

const formatPercentage = (value?: number | null) => (value != null ? `${value}%` : "");

// Decimal columns arrive as text, and "+" on text would join instead of add.
const toNumbers = (values: unknown[]) =>
  values.filter((value) => value !== null && value !== undefined && value !== "").map(Number);
const sum = (values: unknown[]) => toNumbers(values).reduce((total, value) => total + value, 0);
const average = (values: unknown[]) => sum(values) / Math.max(1, toNumbers(values).length);

/** Amounts in different currencies can't be added up, so then the total says so. */
const formatTotal = (amount: number, placements: Placement[]) => {
  const currencies = new Set(placements.map((placement) => placement.salary_currency || "USD"));
  return currencies.size === 1
    ? formatCurrency(amount, [...currencies][0])
    : `${amount.toLocaleString()} (mixed currencies)`;
};

const COLUMNS = {
  id: { header: "Placement ID", accessor: (p) => p.placement_id || p.id },
  job: { header: "Job", accessor: (p) => p.job?.title || "" },
  candidate: { header: "Candidate", accessor: getCandidateName },
  company: { header: "Company", accessor: (p) => p.job?.company_name || "" },
  status: { header: "Status", accessor: (p) => getStatusLabel("placement", p.status) },
  startDate: { header: "Start Date", accessor: (p) => p.start_date || "" },
  salary: { header: "Salary", accessor: (p) => formatMoney(p.salary, p.salary_currency) },
  commissionRate: { header: "Commission %", accessor: (p) => formatPercentage(p.commission_percentage) },
  commission: { header: "Commission Amount", accessor: (p) => formatMoney(p.commission_amount, p.salary_currency) },
  rating: {
    header: "Performance Rating",
    accessor: (p) => (p.performance_rating != null ? `${p.performance_rating} / 5` : "Not rated"),
  },
  onboarding: { header: "Onboarding Status", accessor: (p) => getStatusLabel("onboarding", p.onboarding_status) },
} satisfies Record<string, CsvColumn<Placement>>;

/** The columns of the plain export. Amounts stay numbers, for use in a spreadsheet. */
export const EXPORT_COLUMNS: CsvColumn<Placement>[] = [
  COLUMNS.id,
  COLUMNS.job,
  COLUMNS.candidate,
  COLUMNS.company,
  COLUMNS.status,
  COLUMNS.startDate,
  { header: "Salary", accessor: (p) => p.salary },
  { header: "Currency", accessor: (p) => p.salary_currency || "USD" },
  { header: "Commission", accessor: (p) => p.commission_amount ?? "" },
  { header: "Location", accessor: (p) => p.location || "" },
  { header: "Work Arrangement", accessor: (p) => getStatusLabel("workArrangement", p.work_arrangement) },
  { header: "Recruiter", accessor: (p) => formatPersonName(p.recruiter) || "" },
];

export interface PlacementReport {
  title: string;
  describe: (placements: Placement[]) => ReportStat[];
  columns: CsvColumn<Placement>[];
}

const countReport = (placements: Placement[]) => ({ label: "Total Placements", value: String(placements.length) });
const averageCommission = (placements: Placement[]) => ({
  label: "Avg. Commission / Placement",
  value: formatTotal(sum(placements.map((p) => p.commission_amount)) / placements.length, placements),
});

export const REVENUE_REPORT: PlacementReport = {
  title: "Revenue Report",
  describe: (placements) => [
    countReport(placements),
    { label: "Total Salary Value", value: formatTotal(sum(placements.map((p) => p.salary)), placements) },
    {
      label: "Total Commission Revenue",
      value: formatTotal(sum(placements.map((p) => p.commission_amount)), placements),
    },
    averageCommission(placements),
  ],
  columns: [
    COLUMNS.id,
    COLUMNS.company,
    COLUMNS.candidate,
    COLUMNS.startDate,
    COLUMNS.salary,
    COLUMNS.commissionRate,
    COLUMNS.commission,
    COLUMNS.status,
  ],
};

export const PERFORMANCE_REPORT: PlacementReport = {
  title: "Performance Summary",
  describe: (placements) => {
    const ratings = toNumbers(placements.map((p) => p.performance_rating));
    const onboarded = placements.filter((p) => p.onboarding_status === "completed").length;
    return [
      countReport(placements),
      ...(["active", "completed", "terminated"] as const).map((status) => ({
        label: getStatusLabel("placement", status),
        value: String(placements.filter((p) => p.status === status).length),
      })),
      {
        label: "Avg. Performance Rating",
        value: ratings.length ? `${average(ratings).toFixed(1)} / 5` : "No ratings yet",
      },
      { label: "Onboarding Completion Rate", value: `${Math.round((onboarded / placements.length) * 100)}%` },
    ];
  },
  columns: [COLUMNS.id, COLUMNS.candidate, COLUMNS.company, COLUMNS.status, COLUMNS.rating, COLUMNS.onboarding],
};

export const COMMISSION_REPORT: PlacementReport = {
  title: "Commission Report",
  describe: (placements) => {
    const rates = toNumbers(placements.map((p) => p.commission_percentage));
    return [
      countReport(placements),
      { label: "Total Commission", value: formatTotal(sum(placements.map((p) => p.commission_amount)), placements) },
      { label: "Avg. Commission Rate", value: rates.length ? `${average(rates).toFixed(1)}%` : "—" },
      averageCommission(placements),
    ];
  },
  columns: [COLUMNS.id, COLUMNS.candidate, COLUMNS.company, COLUMNS.salary, COLUMNS.commissionRate, COLUMNS.commission],
};
