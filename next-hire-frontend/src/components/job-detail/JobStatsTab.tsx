import { SimpleTable } from "@/components/shared/SimpleTable";
import type { Tone } from "@/lib/status";
import { ToneBadge } from "@/components/shared/StatusBadge";
import { Clock, Hourglass, Target, Timer } from "lucide-react";
import { StatCardGrid } from "@/components/shared/StatCard";
import { SectionCard } from "@/components/shared/SectionCard";
import { formatDateTime, formatElapsed } from "@/lib/format";
import type { Submission } from "@/services/submissionService";
import { FUNNEL_STAGES, getSubmissionsInStage } from "./stages";

interface StatsJob {
  status: string;
  created_at?: string;
  updated_at?: string;
}

interface Period {
  label: string;
  title: string;
  tone: Tone;
  start: string;
  /** Missing when it is still going on. */
  end?: string;
}

const MS_PER_HOUR = 60 * 60 * 1000;

// Never negative: clocks on different machines can disagree by a little.
const inWords = (hours: number) =>
  hours * MS_PER_HOUR < 60_000 ? "Under a minute" : formatElapsed(hours * MS_PER_HOUR);

const getHours = ({ start, end }: Pick<Period, "start" | "end">) =>
  Math.max(0, ((end ? new Date(end).getTime() : Date.now()) - new Date(start).getTime()) / MS_PER_HOUR);

const getPeriods = (job: StatsJob, submissions: Submission[]): Period[] => {
  const periods: Period[] = [];
  if (job.created_at && job.updated_at) {
    periods.push({
      label: "Created",
      title: "Created",
      tone: "green",
      start: job.created_at,
      end: job.updated_at,
    });
  }
  if (job.status === "active" && job.updated_at) {
    periods.push({ label: "Active", title: "Active", tone: "blue", start: job.updated_at });
  }
  FUNNEL_STAGES.forEach((stage) => {
    const updates = getSubmissionsInStage(submissions, stage.id)
      .map((submission) => submission.updated_at || submission.created_at)
      .sort();
    if (updates.length === 0) return;
    periods.push({
      label: stage.title,
      title: `${stage.title} (${updates.length})`,
      tone: "blue",
      start: updates[0],
      end: updates[updates.length - 1],
    });
  });
  return periods;
};

/** How long a job has spent in each stage, and how many candidates were hired. */
export const JobStatsTab = ({ job, submissions }: { job: StatsJob; submissions: Submission[] }) => {
  const periods = getPeriods(job, submissions).map((period) => ({ ...period, hours: getHours(period) }));
  const averageHours = periods.reduce((sum, period) => sum + period.hours, 0) / (periods.length || 1);
  const longest = periods.reduce((max, period) => (period.hours > max.hours ? period : max), periods[0]);
  const hired = submissions.filter((submission) => submission.status === "hired").length;
  const hiredPercentage = submissions.length > 0 ? (hired / submissions.length) * 100 : null;

  return (
    <div className="space-y-6">
      <StatCardGrid
        cards={[
          {
            title: "Total Time",
            value: job.created_at ? inWords(getHours({ start: job.created_at })) : "—",
            hint: "Since job creation",
            icon: Clock,
            tone: "blue",
          },
          {
            title: "Avg Stage Time",
            value: longest ? inWords(averageHours) : "—",
            hint: "Average per stage",
            icon: Timer,
            tone: "indigo",
          },
          {
            title: "Longest Stage",
            value: longest ? inWords(longest.hours) : "—",
            hint: longest ? `${longest.label} stage` : "No stage data yet",
            icon: Hourglass,
            tone: "orange",
          },
          {
            title: "Efficiency Score",
            value: hiredPercentage === null ? "—" : `${hiredPercentage.toFixed(1)}%`,
            hint: hiredPercentage === null ? "No candidates sourced yet" : `${hired} of ${submissions.length} hired`,
            icon: Target,
            tone: "emerald",
          },
        ]}
      />

      <SectionCard title="Time in Each Stage">
        <SimpleTable
          rows={periods}
          rowKey={(period) => period.label}
          columns={[
            { header: "Status", cell: (period) => <ToneBadge tone={period.tone}>{period.title}</ToneBadge> },
            { header: "Start", cell: (period) => formatDateTime(period.start) },
            { header: "End", cell: (period) => (period.end ? formatDateTime(period.end) : "Current") },
            { header: "Time Elapsed", className: "font-medium", cell: (period) => inWords(period.hours) },
          ]}
        />
      </SectionCard>
    </div>
  );
};
