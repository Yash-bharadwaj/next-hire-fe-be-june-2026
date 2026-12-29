import { DatePicker } from "@/components/shared/DatePicker";
import { ALL, FilterBar, type Option } from "@/components/shared/FilterBar";
import { getStatusLabel } from "@/lib/status";
import type { Report } from "@/services/reportService";
import { PERIODS } from "./reportView";

/** How a report starts. Kept in the address of the page. */
export const NO_REPORT_FILTERS = {
  period: "month",
  from: "",
  to: "",
  client: ALL,
  recruiter: ALL,
  job_type: ALL,
};
export type ReportFilterValues = typeof NO_REPORT_FILTERS;

/** What the report is narrowed to, apart from its period. */
const NOT_NARROWED = { client: ALL, recruiter: ALL, job_type: ALL };
export const isNarrowed = ({ client, recruiter, job_type }: ReportFilterValues) =>
  [client, recruiter, job_type].some((value) => value !== ALL);

/** The same in words, for what leaves the app: "Client: Sunrise Foods". */
export const narrowedTo = ({ client, recruiter, job_type }: ReportFilterValues, { choices }: Report): string[] => {
  const nameOf = (options: Option[], value: string) => options.find((option) => option.value === value)?.label ?? value;
  return [
    client !== ALL && `Client: ${nameOf(choices.clients, client)}`,
    recruiter !== ALL && `Recruiter: ${nameOf(choices.recruiters, recruiter)}`,
    job_type !== ALL && `Job type: ${getStatusLabel("jobType", job_type)}`,
  ].filter((line) => line !== false);
};

interface ReportFiltersProps {
  values: ReportFilterValues;
  onChange: (changes: Partial<ReportFilterValues>) => void;
  /** The one on screen, for the days and the choices. Missing while the first one loads. */
  report: Report | null;
}

export const ReportFilters = ({ values, onChange, report }: ReportFiltersProps) => {
  const { clients = [], recruiters = [], job_types = [] } = report?.choices ?? {};
  const filterBy = (key: keyof typeof NOT_NARROWED, label: string, allLabel: string, options: Option[]) =>
    // With one choice only, there is nothing to choose.
    options.length > 1 || values[key] !== ALL
      ? [{ label, allLabel, value: values[key], onChange: (value: string) => onChange({ [key]: value }), options }]
      : [];
  const isCustom = values.period === "custom";

  return (
    <FilterBar
      filters={[
        {
          label: "Period",
          value: values.period,
          // Their own days start with those on screen.
          onChange: (period) =>
            onChange({ period, from: "", to: "", ...(period === "custom" && { from: report?.from, to: report?.to }) }),
          options: PERIODS,
        },
        ...filterBy("client", "Client", "All Clients", clients),
        ...filterBy("recruiter", "Recruiter", "All Recruiters", recruiters),
        ...filterBy(
          "job_type",
          "Job Type",
          "All Job Types",
          job_types.map((value) => ({ value, label: getStatusLabel("jobType", value) })),
        ),
      ]}
      onClear={() => onChange(NOT_NARROWED)}
    >
      {isCustom && (
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <DatePicker
            aria-label="First Day"
            className="w-full min-w-36 flex-1 sm:w-40"
            required
            value={values.from}
            max={values.to}
            onChange={(from) => onChange({ from })}
          />
          <span className="text-sm text-muted-foreground">to</span>
          <DatePicker
            aria-label="Last Day"
            className="w-full min-w-36 flex-1 sm:w-40"
            required
            value={values.to}
            min={values.from}
            onChange={(to) => onChange({ to })}
          />
        </div>
      )}
    </FilterBar>
  );
};
