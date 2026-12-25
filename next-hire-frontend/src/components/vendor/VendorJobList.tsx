import { useState } from "react";
import { Send } from "lucide-react";
import { Link } from "react-router-dom";
import { JobFacts, JobSkills } from "@/components/jobs/JobFacts";
import { StatusBadge, ToneBadge } from "@/components/shared/StatusBadge";
import { SubmitCandidateDialog } from "@/components/vendor/SubmitCandidateDialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatCount, formatDay } from "@/lib/format";
import type { Job } from "@/services/vendorService";

/** How many candidates the job still takes. Null when it has no limit. */
const getPlacesLeft = ({ max_submissions_allowed: limit, total_submissions: taken }: Job) =>
  limit ? Math.max(0, limit - (taken ?? 0)) : null;

const PlacesLeft = ({ job }: { job: Job }) => {
  const left = getPlacesLeft(job);
  if (left === null) return null;
  if (left === 0) return <ToneBadge tone="red">Full</ToneBadge>;
  return <ToneBadge tone={left <= 2 ? "orange" : "green"}>{formatCount(left, "place")} left</ToneBadge>;
};

/** Open jobs a vendor can fill, one compact row each. */
export const VendorJobList = ({ jobs }: { jobs: Job[] }) => {
  const [submittingTo, setSubmittingTo] = useState<Job | null>(null);
  return (
    <>
      <ul className="divide-y divide-border">
        {jobs.map((job) => (
          <li key={job.id} className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center">
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-semibold text-foreground">
                  <Link to={`/job/${job.id}`} className="hover:text-blue-600 hover:underline">
                    {job.title}
                  </Link>
                </h3>
                <StatusBadge kind="jobType" value={job.job_type} />
                {job.remote_work_allowed && <Badge variant="outline">Remote</Badge>}
                {job.priority === "high" && <ToneBadge tone="green">Featured</ToneBadge>}
                <PlacesLeft job={job} />
              </div>
              <JobFacts job={job} />
              <JobSkills skills={job.required_skills} />
            </div>
            <div className="flex shrink-0 items-center gap-3 sm:flex-col sm:items-end sm:gap-1">
              <Button size="sm" onClick={() => setSubmittingTo(job)} disabled={getPlacesLeft(job) === 0}>
                <Send />
                Submit Candidate
              </Button>
              <span className="text-xs text-muted-foreground">
                {job.vendor_submissions
                  ? `${formatCount(job.vendor_submissions, "candidate")} from you`
                  : "None from you yet"}
                {job.application_deadline && ` • Closes ${formatDay(job.application_deadline)}`}
              </span>
            </div>
          </li>
        ))}
      </ul>
      {submittingTo && <SubmitCandidateDialog job={submittingTo} onClose={() => setSubmittingTo(null)} />}
    </>
  );
};
