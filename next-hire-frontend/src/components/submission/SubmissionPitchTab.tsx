import { RowsSkeleton } from "@/components/Skeletons";
import { Link } from "react-router-dom";
import { Briefcase, Building2, Search, Target, TrendingUp } from "lucide-react";
import { Banner } from "@/components/shared/Banner";
import { Fact, FactGrid } from "@/components/shared/Facts";
import { IconCard } from "@/components/shared/IconCard";
import { EmptyState, ErrorState } from "@/components/shared/States";
import { ScoreBadge } from "@/components/shared/StatusBadge";
import { useApiQuery } from "@/hooks/useApiQuery";
import type { SkillComparisonRow } from "@/lib/skillMatching";
import { getStatusLabel } from "@/lib/status";
import { recruiterService } from "@/services/recruiterService";
import type { Submission } from "@/services/submissionService";
import { SkillMatrixTable } from "./SkillMatrixTable";

const RelatedJobs = ({ submissionId }: { submissionId: string }) => {
  const {
    data: jobs,
    loading,
    error,
    refresh,
  } = useApiQuery({
    key: ["submission", submissionId, "related-jobs"],
    load: async () => (await recruiterService.getRelatedJobsForSubmission(submissionId)).data?.jobs ?? [],
    failureMessage: "Couldn't load related jobs",
  });
  if (loading) return <RowsSkeleton label="Loading related jobs" />;
  if (error) return <ErrorState compact message={error} onRetry={refresh} />;
  if (!jobs?.length) return <EmptyState compact title="No other active jobs match this candidate's skills yet" />;
  return (
    <div className="space-y-4">
      {jobs.map(({ job, matchScore }) => (
        <Link
          key={job.id}
          to={`/dashboard/jobs/${job.id}`}
          className="flex items-start justify-between gap-3 rounded-lg border p-4 transition-colors hover:bg-surface"
        >
          <div>
            <h4 className="font-semibold text-foreground">{job.title}</h4>
            <p className="text-sm text-muted-foreground">
              {[job.company_name, job.location || "Remote"].filter(Boolean).join(" • ")}
            </p>
          </div>
          <ScoreBadge score={matchScore} suffix=" match" />
        </Link>
      ))}
    </div>
  );
};

/** Everything a recruiter needs to present the candidate to the client. */
export const SubmissionPitchTab = ({
  submission,
  skillMatrix,
}: {
  submission: Submission;
  skillMatrix: SkillComparisonRow[];
}) => {
  const { job } = submission;
  const client = job?.client;
  const missing = skillMatrix.filter((row) => !row.matched);
  return (
    <div className="space-y-6">
      <IconCard icon={Briefcase} title="Job Summary">
        <FactGrid columns={2}>
          <Fact label="Position">{job?.title}</Fact>
          <Fact label="Company">{job?.company_name}</Fact>
          <Fact label="Location">{job?.location}</Fact>
          <Fact label="Job Type">{job?.job_type && getStatusLabel("jobType", job.job_type)}</Fact>
        </FactGrid>
        {!!job?.required_skills?.length && (
          <Fact label="Key Requirements">
            <ul className="mt-1 list-inside list-disc space-y-1 text-foreground/80">
              {job.required_skills.map((skill) => (
                <li key={skill}>{skill}</li>
              ))}
            </ul>
          </Fact>
        )}
      </IconCard>
      {client && (
        <IconCard icon={Building2} title="Client Summary">
          <FactGrid columns={2}>
            <Fact label="Company">{client.name}</Fact>
            <Fact label="Industry">{client.industry}</Fact>
            <Fact label="Company Size" className="capitalize">
              {client.company_size}
            </Fact>
            <Fact label="Partnership Status">{client.status && getStatusLabel("partner", client.status)}</Fact>
          </FactGrid>
          <Fact label="About the Company">{client.notes}</Fact>
        </IconCard>
      )}
      <IconCard icon={Target} title="Candidate Skill Matching Matrix">
        <SkillMatrixTable rows={skillMatrix} />
      </IconCard>
      {missing.length > 0 && (
        <IconCard icon={TrendingUp} title="Areas of Improvement">
          {missing.map(({ skill, requirement }) => (
            <Banner key={`${requirement}-${skill}`} tone="warning" title={skill}>
              This {requirement.toLowerCase()} skill has no record on the candidate's profile.
            </Banner>
          ))}
        </IconCard>
      )}
      <IconCard
        icon={Search}
        title="Other Jobs That Could Be of Interest"
        description="Other active jobs ranked by overlap with this candidate's skills"
      >
        <RelatedJobs submissionId={submission.id} />
      </IconCard>
    </div>
  );
};
