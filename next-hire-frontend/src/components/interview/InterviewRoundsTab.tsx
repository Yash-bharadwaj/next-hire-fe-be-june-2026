import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { CheckCircle, Circle, Clock, History, Play, Plus, XCircle, type LucideIcon } from "lucide-react";
import { RowsSkeleton } from "@/components/Skeletons";
import { IconCard } from "@/components/shared/IconCard";
import { countStatuses } from "@/components/shared/JobGroup";
import { SectionCard } from "@/components/shared/SectionCard";
import { StarRating } from "@/components/shared/StarRating";
import { EmptyState, ErrorState } from "@/components/shared/States";
import { StatusBadge, ToneBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import { useApiQuery } from "@/hooks/useApiQuery";
import { formatDate, formatDateTime, formatDuration } from "@/lib/format";
import { getStatusLabel } from "@/lib/status";
import { cn } from "@/lib/utils";
import { interviewService, type Interview, type InterviewStatus } from "@/services/interviewService";
import { ScheduleInterviewDialog } from "./InterviewDialogs";
import { byDate, DEFAULT_MINUTES, getInterviewerName, STATUS_OPTIONS } from "./interviewView";

const MAX_ROUNDS = 50;

const STEPS: Record<InterviewStatus, { className: string; icon: LucideIcon }> = {
  completed: { className: "bg-green-500 border-green-400", icon: CheckCircle },
  in_progress: { className: "bg-orange-500 border-orange-400", icon: Play },
  scheduled: { className: "bg-blue-500 border-blue-400", icon: Clock },
  cancelled: { className: "bg-red-500 border-red-400", icon: XCircle },
  no_show: { className: "bg-gray-400 border-input", icon: Circle },
};

/** The rounds as steps on a line, green up to the last completed one. */
const RoundSteps = ({ rounds }: { rounds: Interview[] }) => (
  <ol className="flex justify-between overflow-x-auto pb-2">
    {rounds.map((round, index) => {
      const { className, icon: Icon } = STEPS[round.status];
      const isLast = index === rounds.length - 1;
      return (
        <li key={round.id} className="relative flex min-w-32 flex-1 flex-col items-center">
          {!isLast && (
            <span
              className={cn(
                "absolute left-1/2 top-8 h-0.5 w-full",
                round.status === "completed" ? "bg-green-400" : "bg-border",
              )}
            />
          )}
          <span
            className={cn(
              "relative flex h-16 w-16 items-center justify-center rounded-full border-4 text-white shadow-lg",
              className,
            )}
          >
            <Icon className="size-6" />
          </span>
          <div className="mt-3 space-y-1 px-2 text-center">
            <p className="text-sm font-semibold text-foreground">
              {getStatusLabel("interviewType", round.interview_type)}
            </p>
            <StatusBadge kind="interview" value={round.status} />
            <p className="text-xs text-muted-foreground">{formatDate(round.scheduled_at)}</p>
          </div>
        </li>
      );
    })}
  </ol>
);

const RoundCard = ({ round, isCurrent }: { round: Interview; isCurrent: boolean }) => {
  const navigate = useNavigate();
  return (
    <div className={cn("rounded-lg border p-4", isCurrent && "border-blue-300 bg-blue-50/40")}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <StatusBadge kind="interview" value={round.status} />
            <StatusBadge kind="interviewType" value={round.interview_type} />
            {isCurrent && <ToneBadge tone="blue">Viewing</ToneBadge>}
          </div>
          <p className="text-sm text-foreground/80">{formatDateTime(round.scheduled_at)}</p>
          <p className="text-xs text-muted-foreground">{formatDuration(round.duration_minutes || DEFAULT_MINUTES)}</p>
        </div>
        <div className="flex flex-col items-end gap-1 text-sm text-muted-foreground">
          {getInterviewerName(round)}
          {round.rating && <StarRating value={round.rating} />}
        </div>
      </div>
      {round.feedback && <p className="mt-2 rounded bg-white/70 p-2 text-sm text-foreground/80">{round.feedback}</p>}
      {!isCurrent && (
        <Button
          variant="link"
          className="mt-1 h-auto px-0"
          onClick={() => navigate(`/dashboard/interviews/${round.id}`)}
        >
          View Round
        </Button>
      )}
    </div>
  );
};

interface InterviewRoundsTabProps {
  interviewId: string;
  submission: NonNullable<Interview["submission"]>;
}

/** Every interview of the same application, in order. */
export const InterviewRoundsTab = ({ interviewId, submission }: InterviewRoundsTabProps) => {
  const [scheduling, setScheduling] = useState(false);
  const { data, loading, error, refresh } = useApiQuery({
    key: ["submission", submission.id, "interviews"],
    load: async () =>
      (await interviewService.getInterviews({ submission_id: submission.id, limit: MAX_ROUNDS })).data.interviews,
    failureMessage: "Couldn't load interview rounds",
  });
  const rounds = [...(data ?? [])].sort(byDate);
  const counts = countStatuses(rounds);

  return (
    <div className="space-y-6">
      {rounds.length > 0 && (
        <SectionCard title="Interview Process Flow" tone="orange">
          <RoundSteps rounds={rounds} />
        </SectionCard>
      )}
      <IconCard
        icon={History}
        title="Interview Rounds"
        action={
          <Button size="sm" onClick={() => setScheduling(true)}>
            <Plus />
            Schedule Next Round
          </Button>
        }
      >
        {loading ? (
          <RowsSkeleton label="Loading rounds" />
        ) : error ? (
          <ErrorState compact message={error} onRetry={refresh} />
        ) : rounds.length === 0 ? (
          <EmptyState compact title="No interview rounds found" />
        ) : (
          rounds.map((round) => <RoundCard key={round.id} round={round} isCurrent={round.id === interviewId} />)
        )}
        <dl className="grid grid-cols-2 gap-3 pt-3 sm:grid-cols-5">
          {STATUS_OPTIONS.map(({ value, label }) => (
            <div key={value} className="flex flex-col-reverse rounded-lg bg-surface p-3 text-center">
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="text-xl font-semibold text-foreground">{counts[value] ?? 0}</dd>
            </div>
          ))}
        </dl>
      </IconCard>
      {scheduling && (
        <ScheduleInterviewDialog
          submission={submission}
          onClose={() => setScheduling(false)}
          onDone={() => {
            setScheduling(false);
            refresh();
          }}
        />
      )}
    </div>
  );
};
