import { Heart, Send } from "lucide-react";
import { Link } from "react-router-dom";
import { JobFacts, JobSkills } from "@/components/jobs/JobFacts";
import { IconButton } from "@/components/shared/IconButton";
import { StatusBadge, ToneBadge } from "@/components/shared/StatusBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatCount, formatDay } from "@/lib/format";
import { publicDescription } from "@/lib/jobDescription";
import type { Job } from "@/services/jobService";

interface OpenJobCardProps {
  job: Job;
  /** False for people who work here and don't apply themselves. */
  canApply?: boolean;
  /** Only for signed-in candidates. */
  onSave?: (saved: boolean) => void;
}

/** An open job, as someone looking for work sees it. */
export const OpenJobCard = ({ job, canApply = true, onSave }: OpenJobCardProps) => {
  const text = publicDescription(job);
  return (
    <div className="flex flex-col gap-3 rounded-lg border bg-white p-4 transition-shadow hover:shadow-md sm:flex-row sm:justify-between">
      <div className="min-w-0 flex-1 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-semibold text-foreground">
            <Link to={`/job/${job.id}`} className="hover:text-blue-600 hover:underline">
              {job.title}
            </Link>
          </h3>
          <StatusBadge kind="jobType" value={job.job_type} />
          {job.remote_work_allowed && <Badge variant="outline">Remote</Badge>}
          {job.priority === "high" && <ToneBadge tone="green">Featured</ToneBadge>}
        </div>
        <JobFacts job={job} />
        {text && <p className="line-clamp-2 text-sm text-muted-foreground">{text}</p>}
        <JobSkills skills={job.required_skills} />
      </div>
      <div className="flex shrink-0 items-center gap-2 sm:flex-col sm:items-end">
        <div className="flex items-center gap-2">
          {onSave && (
            <IconButton
              label={job.is_saved ? "Remove from saved jobs" : "Save job"}
              icon={Heart}
              variant="outline"
              aria-pressed={Boolean(job.is_saved)}
              onClick={() => onSave(!job.is_saved)}
              className={job.is_saved ? "border-red-200 text-red-600" : undefined}
              iconClassName={job.is_saved ? "fill-current" : undefined}
            />
          )}
          {job.has_applied ? (
            <ToneBadge tone="green">Applied</ToneBadge>
          ) : canApply ? (
            <Button size="sm" asChild>
              <Link to={`/job/${job.id}/apply`}>
                <Send />
                Apply
              </Link>
            </Button>
          ) : null}
        </div>
        <p className="text-xs text-muted-foreground sm:text-right">
          {job.submission_count !== undefined && formatCount(job.submission_count, "applicant")}
          {job.application_deadline && <span className="block">Closes {formatDay(job.application_deadline)}</span>}
        </p>
      </div>
    </div>
  );
};
