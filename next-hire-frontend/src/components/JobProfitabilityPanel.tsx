import type { WithAccess } from "@/lib/access";
import { createContext, useContext, useState, type ReactNode } from "react";
import {
  Briefcase,
  ChevronDown,
  Clock,
  Banknote,
  Plus,
  Star,
  Target,
  Trash2,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";
import { RowsSkeleton } from "@/components/Skeletons";
import { firstRate } from "@/components/job-detail/jobView";
import { Banner } from "@/components/shared/Banner";
import { IconButton } from "@/components/shared/IconButton";
import { EmptyState } from "@/components/shared/States";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatPct, type useJobProfitability } from "@/hooks/useJobProfitability";
import { formatCurrency } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { JobProfitability } from "@/services/recruiterService";

type PanelTone = "green" | "red" | "orange" | "blue" | "yellow" | "purple";

const TONES: Record<PanelTone, { border: string; header: string; text: string; total: string }> = {
  green: {
    border: "border-green-200/50",
    header: "from-green-50 to-green-100",
    text: "text-green-600",
    total: "border-green-200 bg-green-50 text-green-800",
  },
  red: {
    border: "border-red-200/50",
    header: "from-red-50 to-red-100",
    text: "text-red-600",
    total: "border-red-200 bg-red-50 text-red-800",
  },
  orange: {
    border: "border-orange-200/50",
    header: "from-orange-50 to-orange-100",
    text: "text-orange-600",
    total: "border-orange-200 bg-orange-50 text-orange-800",
  },
  blue: {
    border: "border-blue-200/50",
    header: "from-blue-50 to-blue-100",
    text: "text-blue-600",
    total: "border-blue-200 bg-blue-50 text-blue-800",
  },
  yellow: {
    border: "border-yellow-200/50",
    header: "from-yellow-50 to-yellow-100",
    text: "text-yellow-600",
    total: "border-yellow-200 bg-yellow-50 text-yellow-800",
  },
  purple: {
    border: "border-purple-200/50",
    header: "from-purple-50 to-purple-100",
    text: "text-purple-600",
    total: "border-purple-200 bg-purple-50 text-purple-800",
  },
};

/** An hourly line is rate times hours; the others are one amount. */
type HourlySection = "revenue" | "direct_cost";
type Line = { label: string; key: string; hourly?: boolean };

const LINES: Record<HourlySection, Line[]> = {
  revenue: [
    { label: "Bill Rate", key: "billRate", hourly: true },
    { label: "Overtime", key: "overTime", hourly: true },
    { label: "Fees and Incentives", key: "incentives" },
  ],
  direct_cost: [
    { label: "Pay Rate", key: "payRate", hourly: true },
    { label: "Overtime Pay Rate", key: "otPayRate", hourly: true },
    { label: "Discount", key: "discount" },
    { label: "Vendor Commission", key: "vendorCommission" },
  ],
};

const OVERHEADS: { label: string; key: keyof JobProfitability["overheads"] }[] = [
  { label: "Recruiter Commission", key: "recruiterCommission" },
  { label: "Employee Benefits", key: "employeeBenefits" },
  { label: "Per Diems", key: "perDiems" },
  { label: "Employer Taxes", key: "employerTaxes" },
];

interface NumberInputProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
}

/** Whether the figures are changed or only looked at. */
const CanEdit = createContext(false);

const NumberInput = ({ label, value, onChange }: NumberInputProps) => {
  if (!useContext(CanEdit)) return <span className="tabular-nums">{value.toLocaleString("en-US")}</span>;
  return (
    <Input
      aria-label={label}
      type="number"
      min={0}
      className="w-24"
      value={value}
      onChange={(event) => onChange(Number(event.target.value))}
    />
  );
};

interface PanelSectionProps {
  title: string;
  icon: LucideIcon;
  tone: PanelTone;
  /** Next to the title. */
  action?: ReactNode;
  children: ReactNode;
}

const PanelSection = ({ title, icon: Icon, tone, action, children }: PanelSectionProps) => {
  const [open, setOpen] = useState(true);
  const { border, header, text } = TONES[tone];
  return (
    <Card className={cn("card-gradient overflow-hidden shadow-lg", border)}>
      <Collapsible open={open} onOpenChange={setOpen}>
        <CardHeader
          className={cn("flex-row items-center justify-between space-y-0 border-b bg-gradient-to-r", header, border)}
        >
          <CollapsibleTrigger className="flex flex-1 items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2">
              <Icon className={cn("size-5", text)} />
              {title}
            </CardTitle>
            <ChevronDown className={cn("size-5 transition-transform", text, open && "rotate-180")} />
          </CollapsibleTrigger>
          {action && <div className="pl-4">{action}</div>}
        </CardHeader>
        <CollapsibleContent>
          <CardContent className="overflow-x-auto p-0">{children}</CardContent>
        </CollapsibleContent>
      </Collapsible>
    </Card>
  );
};

const Headings = ({ names }: { names: string[] }) => (
  <TableHeader>
    <TableRow>
      {names.map((name) => (
        <TableHead key={name}>{name}</TableHead>
      ))}
    </TableRow>
  </TableHeader>
);

interface MarginCardProps {
  title: string;
  icon: LucideIcon;
  tone: PanelTone;
  from: { label: string; value: string };
  minus: { label: string; value: string };
  total: string;
  share: string;
}

const MarginCard = ({ title, icon: Icon, tone, from, minus, total, share }: MarginCardProps) => {
  const { border, header, text, total: totalClass } = TONES[tone];
  return (
    <Card className={cn("card-gradient overflow-hidden shadow-lg", border)}>
      <CardHeader className={cn("border-b bg-gradient-to-r", header, border)}>
        <CardTitle className="flex items-center gap-2">
          <Icon className={cn("size-5", text)} />
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 p-6">
        <div className="flex items-center justify-between border-b py-2">
          <span className="text-muted-foreground">{from.label}</span>
          <span className="font-semibold text-foreground">{from.value}</span>
        </div>
        <div className="flex items-center justify-between border-b py-2">
          <span className="text-muted-foreground">{minus.label}</span>
          <span className="font-semibold text-red-600">-{minus.value}</span>
        </div>
        <div className={cn("flex items-center justify-between rounded-lg border px-4 py-3 font-semibold", totalClass)}>
          <span>{title}</span>
          <span className="text-xl">{total}</span>
        </div>
        <p className="text-center text-sm text-muted-foreground">{share} of total revenue</p>
      </CardContent>
    </Card>
  );
};

interface JobProfitabilityPanelProps {
  /** Lives in the page, so that changes survive a visit to another tab. */
  state: ReturnType<typeof useJobProfitability>;
  /** Says how to start while nothing is entered: with the bill rate of a contract, or the fee for a hire. */
  job?: Parameters<typeof firstRate>[0] & WithAccess;
  canEdit: boolean;
}

export const JobProfitabilityPanel = ({ state, job, canEdit }: JobProfitabilityPanelProps) => {
  const currency = job?.salary_currency || "USD";
  const { profitability, loading, totals, updateDraft } = state;
  const money = (amount: number) => formatCurrency(amount, currency);
  const pct = (amount: number) => formatPct(amount, totals.totalRevenue);

  if (loading || !profitability) return <RowsSkeleton label="Loading profitability" />;

  const start = job && firstRate(job);
  const isEmpty =
    !totals.totalRevenue && !totals.totalDirectCost && !totals.totalOverheads && !totals.totalOneTimeCosts;
  const fillIn = (billRate: NonNullable<typeof start>) =>
    updateDraft((draft) => ({ ...draft, revenue: { ...draft.revenue, billRate } }));

  const renderLine = (section: HourlySection, tone: PanelTone) =>
    function LineRow({ label, key, hourly }: Line) {
      const values = (profitability[section] as Record<string, { rate?: number; hours?: number; amount?: number }>)[
        key
      ];
      const change = (part: "rate" | "hours" | "amount") => (value: number) =>
        updateDraft((draft) => ({
          ...draft,
          [section]: { ...draft[section], [key]: { ...values, [part]: value } },
        }));
      const amount = hourly ? (values.rate ?? 0) * (values.hours ?? 0) : (values.amount ?? 0);
      return (
        <TableRow key={key}>
          <TableCell className="font-medium">{label}</TableCell>
          <TableCell>
            {hourly ? <NumberInput label={label} value={values.rate ?? 0} onChange={change("rate")} /> : "—"}
          </TableCell>
          <TableCell>
            {hourly ? (
              <NumberInput label={`${label} hours`} value={values.hours ?? 0} onChange={change("hours")} />
            ) : (
              "—"
            )}
          </TableCell>
          <TableCell className={cn("font-semibold", TONES[tone].text)}>
            {hourly || !canEdit ? (
              money(amount)
            ) : (
              <NumberInput label={label} value={amount} onChange={change("amount")} />
            )}
          </TableCell>
          <TableCell className="text-sm text-muted-foreground">{pct(amount)}</TableCell>
        </TableRow>
      );
    };

  const setCosts = (change: (costs: JobProfitability["one_time_costs"]) => JobProfitability["one_time_costs"]) =>
    updateDraft((draft) => ({ ...draft, one_time_costs: change(draft.one_time_costs) }));
  const setCost = (index: number, changes: Partial<JobProfitability["one_time_costs"][number]>) =>
    setCosts((costs) => costs.map((cost, at) => (at === index ? { ...cost, ...changes } : cost)));

  const summary: { label: string; value: number; tone: PanelTone }[] = [
    { label: "Total Revenue", value: totals.totalRevenue, tone: "green" },
    { label: "Total Direct Cost", value: totals.totalDirectCost, tone: "red" },
    { label: "Total Overheads", value: totals.totalOverheads, tone: "orange" },
    { label: "One-Time Costs", value: totals.totalOneTimeCosts, tone: "blue" },
    { label: `Net Margin (${pct(totals.netMargin)})`, value: totals.netMargin, tone: "purple" },
  ];

  return (
    <CanEdit.Provider value={canEdit}>
      <div className="space-y-6">
        <h3 className="text-base font-semibold text-foreground">Profitability Analysis</h3>

        {canEdit && isEmpty && start && (
          <Banner
            title="Nothing is entered yet"
            action={
              <Button size="sm" variant="outline" onClick={() => fillIn(start)}>
                Fill In From Job
              </Button>
            }
          >
            The job names a bill rate of about {money(start.rate)} an hour. Start with it for a working year, then add
            what the work costs you.
          </Banner>
        )}
        {canEdit && isEmpty && job && job.job_type !== "contract" && (
          <Banner title="Nothing is entered yet">
            The client pays the salary of this hire. Enter your fee under Fees and Incentives, then add what the hire
            costs you.
          </Banner>
        )}

        <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
          {summary.map(({ label, value, tone }) => (
            <Card key={tone} className={cn("card-gradient shadow-lg", TONES[tone].border)}>
              <CardContent className="p-4 text-center">
                <p className={cn("text-xl font-semibold", TONES[tone].text)}>{money(value)}</p>
                <p className="text-sm text-muted-foreground">{label}</p>
              </CardContent>
            </Card>
          ))}
        </div>

        <PanelSection title="Revenue" icon={TrendingUp} tone="green">
          <Table>
            <Headings names={["Component", "Rate", "Hours", "Amount", "%"]} />
            <TableBody>{LINES.revenue.map(renderLine("revenue", "green"))}</TableBody>
          </Table>
        </PanelSection>

        <PanelSection title="Direct Cost" icon={Banknote} tone="red">
          <Table>
            <Headings names={["Component", "Rate", "Hours", "Amount", "%"]} />
            <TableBody>{LINES.direct_cost.map(renderLine("direct_cost", "red"))}</TableBody>
          </Table>
        </PanelSection>

        <PanelSection title="Overheads" icon={Briefcase} tone="orange">
          <Table>
            <Headings names={["Component", "Amount", "%"]} />
            <TableBody>
              {OVERHEADS.map(({ label, key }) => (
                <TableRow key={key}>
                  <TableCell className="font-medium">{label}</TableCell>
                  <TableCell>
                    <NumberInput
                      label={label}
                      value={profitability.overheads[key] ?? 0}
                      onChange={(value) =>
                        updateDraft((draft) => ({ ...draft, overheads: { ...draft.overheads, [key]: value } }))
                      }
                    />
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {pct(profitability.overheads[key] ?? 0)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </PanelSection>

        <PanelSection
          title="One-Time Costs"
          icon={Clock}
          tone="blue"
          action={
            canEdit && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setCosts((costs) => [...costs, { label: "New Cost", amount: 0 }])}
              >
                <Plus />
                Add Line
              </Button>
            )
          }
        >
          {profitability.one_time_costs.length === 0 ? (
            <EmptyState compact title="No one-time costs added" />
          ) : (
            <Table>
              <TableBody>
                {profitability.one_time_costs.map((cost, index) => (
                  <TableRow key={index}>
                    <TableCell>
                      {!canEdit ? (
                        cost.label
                      ) : (
                        <Input
                          aria-label="Cost Name"
                          value={cost.label}
                          onChange={(event) => setCost(index, { label: event.target.value })}
                        />
                      )}
                    </TableCell>
                    <TableCell>
                      <NumberInput
                        label="Cost Amount"
                        value={cost.amount}
                        onChange={(amount) => setCost(index, { amount })}
                      />
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">{pct(cost.amount)}</TableCell>
                    <TableCell>
                      {canEdit && (
                        <IconButton
                          label="Delete"
                          icon={Trash2}
                          danger
                          variant="outline"
                          onClick={() => setCosts((costs) => costs.filter((_, at) => at !== index))}
                        />
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </PanelSection>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <MarginCard
            title="Operating Margin"
            icon={Target}
            tone="yellow"
            from={{ label: "Gross Margin", value: money(totals.grossMargin) }}
            minus={{ label: "Overheads", value: money(totals.totalOverheads) }}
            total={money(totals.operatingMargin)}
            share={pct(totals.operatingMargin)}
          />
          <MarginCard
            title="Net Margin"
            icon={Star}
            tone="purple"
            from={{ label: "Operating Margin", value: money(totals.operatingMargin) }}
            minus={{ label: "One-Time Costs", value: money(totals.totalOneTimeCosts) }}
            total={money(totals.netMargin)}
            share={pct(totals.netMargin)}
          />
        </div>
      </div>
    </CanEdit.Provider>
  );
};
