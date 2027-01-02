import { useState } from "react";
import { Link } from "react-router-dom";
import {
  Banknote,
  Briefcase,
  Building2,
  CalendarCheck,
  Clock,
  FileText,
  Hourglass,
  Percent,
  Repeat,
  Target,
  Timer,
  Trophy,
  Undo2,
  UserCheck,
  UserX,
  Wallet,
} from "lucide-react";
import { ReportChart } from "@/components/reports/ReportChart";
import { ReportTable } from "@/components/reports/ReportTable";
import { exportOf } from "@/components/reports/reportExport";
import { isNarrowed, narrowedTo, NO_REPORT_FILTERS, ReportFilters } from "@/components/reports/ReportFilters";
import {
  barTitle,
  beforeOf,
  changeOf,
  formatPercent,
  goalOf,
  PERIODS,
  shortDay,
} from "@/components/reports/reportView";
import { Banner } from "@/components/shared/Banner";
import { ExportMenu } from "@/components/shared/ExportMenu";
import { ALL } from "@/components/shared/FilterBar";
import { OptionSelect } from "@/components/shared/OptionSelect";
import { PageHeader } from "@/components/shared/PageHeader";
import { RefreshButton } from "@/components/shared/RefreshButton";
import { StatCardGrid } from "@/components/shared/StatCard";
import { ErrorState } from "@/components/shared/States";
import { Card } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useReport } from "@/hooks/useReport";
import { useUrlFilters } from "@/hooks/useUrlFilters";
import { formatCompactCurrency, formatCount, formatCurrency, formatDay, formatElapsed } from "@/lib/format";
import type { Report, ReportBar } from "@/services/reportService";

const TABS = [
  { value: "performance", label: "Performance" },
  { value: "financial", label: "Financial" },
  { value: "clients", label: "Clients" },
  { value: "industries", label: "Industries" },
];
const MOST_IN_CHART = 8;
const DEFAULT_FILTERS = { tab: "performance", ...NO_REPORT_FILTERS };

/** Where the applications of the period stand today. */
const OUTCOMES = [
  { key: "in_progress", title: "In Progress", icon: Hourglass, tone: "amber" },
  { key: "hired", title: "Hired", icon: UserCheck, tone: "green" },
  { key: "rejected", title: "Rejected", icon: UserX, tone: "red" },
  { key: "withdrawn", title: "Withdrawn", icon: Undo2, tone: "gray" },
] as const;

/** Shown while the first numbers load, so that the page keeps its shape. */
const NO_TOTALS: Report["totals"] = {
  applications: 0,
  outcomes: { in_progress: 0, hired: 0, rejected: 0, withdrawn: 0 },
  interviews: 0,
  placements: 0,
  interview_rate: null,
  placement_rate: null,
  days_to_fill: null,
  response_hours: null,
};

const Reports = () => {
  const { filters, setFilters } = useUrlFilters(DEFAULT_FILTERS);
  const tab = TABS.find(({ value }) => value === filters.tab)?.value ?? "performance";
  const { from, to, client, recruiter, job_type } = filters;
  const isWhole = filters.period !== "custom" || (from && to);
  const period = PERIODS.find(({ value }) => value === filters.period && isWhole)?.value ?? "month";
  const {
    data: report,
    loading,
    refreshing,
    error,
    missing,
    refresh,
  } = useReport({
    period,
    ...(period === "custom" && { from, to }),
    ...(client !== ALL && { client }),
    ...(recruiter !== ALL && { recruiter }),
    ...(job_type !== ALL && { job_type }),
  });

  const [chosenCurrency, setCurrency] = useState("");
  const currencies = report?.currencies ?? [];
  const currency = currencies.includes(chosenCurrency) ? chosenCurrency : (currencies[0] ?? "USD");

  const {
    totals = NO_TOTALS,
    previous = NO_TOTALS,
    goals = {},
    series = [],
    clients = [],
    industries = [],
  } = report ?? {};
  // A server from before this number says nothing about it.
  const outcomes = totals.outcomes ?? NO_TOTALS.outcomes;
  const money = report?.money[currency];
  const revenue = money?.revenue ?? 0;
  const amount = (value?: number | null) => (value ? formatCurrency(value, currency) : "—");
  const compact = (value: number) => formatCompactCurrency(value, currency) ?? "";
  const revenueChange = money?.previous_revenue
    ? ((revenue - money.previous_revenue) / money.previous_revenue) * 100
    : 0;
  const nameOfBar = (bar: ReportBar) => (report ? shortDay(bar.day, report) : "");
  const titleOfBar = (bar: ReportBar) => (report ? barTitle(bar, report) : "");
  const revenueOf = (row: Pick<ReportBar, "revenue">) => row.revenue[currency] ?? 0;

  /** A goal is for everything that the person does in a month. */
  const goal = (value: number, wanted?: number, label?: string) =>
    period === "month" && !isNarrowed(filters) ? goalOf(value, wanted, label) : undefined;
  const days = report ? `${formatDay(report.from)} to ${formatDay(report.to)}` : "";

  const revenueCard = {
    title: "Revenue",
    value: formatCurrency(revenue, currency),
    icon: Banknote,
    tone: "green" as const,
    ...(revenueChange && { ...changeOf(revenueChange, 0, { unit: "%" }) }),
    // The goal is set in dollars.
    progress: currency === "USD" ? goal(revenue, goals.revenue, compact(goals.revenue ?? 0)) : undefined,
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Reports & Analytics"
        description={
          report
            ? `Your jobs and placements from ${days}, compared with ${beforeOf(report, period)}`
            : "Your jobs and placements"
        }
        actions={
          <>
            <RefreshButton onClick={refresh} loading={refreshing} />
            {currencies.length > 1 && (
              <OptionSelect
                aria-label="Currency"
                className="w-24"
                value={currency}
                onChange={setCurrency}
                options={currencies.map((value) => ({ value, label: value }))}
              />
            )}
            {report && (
              <ExportMenu
                {...exportOf(report, tab, titleOfBar)}
                about={[days, ...narrowedTo(filters, report)].join(" | ")}
              />
            )}
          </>
        }
      />

      <ReportFilters values={filters} onChange={setFilters} report={report} />

      {missing ? (
        <Card>
          <ErrorState title="The report could not be loaded" message={error} onRetry={refresh} />
        </Card>
      ) : (
        <>
          <StatCardGrid
            loading={loading}
            cards={[
              revenueCard,
              {
                title: "Placements",
                value: totals.placements,
                icon: Trophy,
                tone: "blue",
                ...changeOf(totals.placements, previous.placements),
                progress: goal(totals.placements, goals.placements),
              },
              {
                title: "Applications",
                value: totals.applications,
                icon: FileText,
                tone: "purple",
                ...changeOf(totals.applications, previous.applications),
                progress: goal(totals.applications, goals.submissions),
              },
              {
                title: "Active Clients",
                value: report?.client_totals.active ?? 0,
                hint: "with open jobs",
                icon: Building2,
                tone: "orange",
              },
            ]}
          />

          <Tabs value={tab} onValueChange={(value) => setFilters({ tab: value })} className="space-y-4">
            <TabsList>
              {TABS.map(({ value, label }) => (
                <TabsTrigger key={value} value={value}>
                  {label}
                </TabsTrigger>
              ))}
            </TabsList>

            <TabsContent value="performance" className="space-y-4">
              <StatCardGrid
                loading={loading}
                cards={[
                  {
                    title: "Interview Rate",
                    value: formatPercent(totals.interview_rate),
                    hint: "of applications",
                    icon: CalendarCheck,
                    tone: "purple",
                  },
                  {
                    title: "Placement Rate",
                    value: formatPercent(totals.placement_rate),
                    hint: "of applications",
                    icon: Target,
                    tone: "green",
                  },
                  {
                    title: "Avg Time to Fill",
                    value: totals.days_to_fill === null ? "—" : formatElapsed(totals.days_to_fill * 86_400_000),
                    hint: "from job to placement",
                    icon: Timer,
                    tone: "blue",
                  },
                  {
                    title: "Response Time",
                    value: totals.response_hours === null ? "—" : formatElapsed(totals.response_hours * 3_600_000),
                    hint: "to the first review",
                    icon: Clock,
                    tone: "orange",
                  },
                ]}
              />
              <StatCardGrid
                loading={loading}
                cards={OUTCOMES.map(({ key, ...card }) => ({
                  ...card,
                  value: outcomes[key],
                  hint: totals.applications
                    ? `${formatPercent((outcomes[key] / totals.applications) * 100)} of applications`
                    : "of applications",
                }))}
              />
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <ReportChart
                  title="Applications"
                  rows={series}
                  bars={[{ key: "applications", label: "Applications", of: (bar) => bar.applications }]}
                  nameOf={nameOfBar}
                  titleOf={titleOfBar}
                  emptyText="No applications in this period"
                />
                <ReportChart
                  title="Interviews and Placements"
                  rows={series}
                  bars={[
                    { key: "interviews", label: "Interviews", of: (bar) => bar.interviews },
                    { key: "placements", label: "Placements", of: (bar) => bar.placements },
                  ]}
                  nameOf={nameOfBar}
                  titleOf={titleOfBar}
                  emptyText="No interviews or placements in this period"
                />
              </div>
            </TabsContent>

            <TabsContent value="financial" className="space-y-4">
              {!!money?.without_commission && (
                <Banner title={`${formatCount(money.without_commission, "placement")} without a commission`}>
                  <p>
                    Revenue counts the commission of each placement. Enter the missing ones on the{" "}
                    <Link to="/dashboard/placements" className="underline">
                      Placements page
                    </Link>
                    .
                  </p>
                </Banner>
              )}
              <StatCardGrid
                loading={loading}
                cards={[
                  { title: "Avg Commission", value: amount(money?.average_commission), icon: Wallet, tone: "green" },
                  {
                    title: "Avg Commission %",
                    value: formatPercent(money?.average_margin ?? null),
                    icon: Percent,
                    tone: "blue",
                  },
                  { title: "Avg Salary", value: amount(money?.average_salary), icon: Banknote, tone: "purple" },
                ]}
              />
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <ReportChart
                  title="Revenue"
                  rows={series}
                  bars={[{ key: "revenue", label: "Revenue", of: revenueOf }]}
                  nameOf={nameOfBar}
                  titleOf={titleOfBar}
                  format={compact}
                  emptyText="No revenue in this period"
                />
                <ReportChart
                  title="Revenue by Client"
                  rows={[...clients].sort((a, b) => revenueOf(b) - revenueOf(a)).slice(0, MOST_IN_CHART)}
                  bars={[{ key: "revenue", label: "Revenue", of: revenueOf }]}
                  nameOf={({ name }) => name}
                  isSideways
                  format={compact}
                  emptyText="No revenue in this period"
                />
              </div>
            </TabsContent>

            <TabsContent value="clients" className="space-y-4">
              <StatCardGrid
                loading={loading}
                cards={[
                  { title: "Active Clients", value: report?.client_totals.active ?? 0, icon: Building2, tone: "green" },
                  {
                    title: "Clients with a Placement",
                    value: report?.client_totals.hired ?? 0,
                    hint: "since the start",
                    icon: Briefcase,
                    tone: "blue",
                  },
                  {
                    title: "Came Back for More",
                    value: report?.client_totals.came_back ?? 0,
                    hint: "two placements or more",
                    icon: Repeat,
                    tone: "purple",
                  },
                ]}
              />
              <ReportTable
                title="Top Clients"
                rows={clients}
                nameLabel="Client"
                linkOf={({ id }) => (id ? `/dashboard/business-partners/${id}` : undefined)}
                more={{ label: "Industry", of: ({ industry }) => industry }}
                currency={currency}
                emptyText="No clients with open jobs or applications in this period"
              />
            </TabsContent>

            <TabsContent value="industries" className="space-y-4">
              <ReportChart
                title="Applications and Placements by Industry"
                rows={industries.slice(0, MOST_IN_CHART)}
                bars={[
                  { key: "applications", label: "Applications", of: (row) => row.applications },
                  { key: "placements", label: "Placements", of: (row) => row.placements },
                ]}
                nameOf={({ name }) => name}
                isSideways
                emptyText="No applications or placements in this period"
              />
              <ReportTable
                title="All Industries"
                rows={industries}
                nameLabel="Industry"
                more={{ label: "Clients", of: (row) => row.clients }}
                currency={currency}
                emptyText="The industry of a client is set on its page"
              />
            </TabsContent>
          </Tabs>
        </>
      )}
    </div>
  );
};

export default Reports;
