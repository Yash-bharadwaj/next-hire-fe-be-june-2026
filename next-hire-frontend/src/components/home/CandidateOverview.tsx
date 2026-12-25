import type { ReactNode } from "react";
import { ArrowUpRight, Briefcase, FileText } from "lucide-react";
import { Link } from "react-router-dom";
import { getNextStep } from "@/components/submission/nextStep";
import { RowsSkeleton } from "@/components/Skeletons";
import { Banner } from "@/components/shared/Banner";
import { AddSkillsFirst } from "@/components/jobs/AddSkillsFirst";
import { EmptyState, ErrorState } from "@/components/shared/States";
import { KeepHeight } from "@/components/shared/KeepHeight";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useApiQuery } from "@/hooks/useApiQuery";
import { formatSalaryRange, formatTimeAgo } from "@/lib/format";
import type { DashboardStats, ProfilePart } from "@/services/dashboardService";
import { jobService } from "@/services/jobService";
import { submissionService } from "@/services/submissionService";

const SHOWN = 4;

const PROFILE_PARTS: Record<ProfilePart, string> = {
  phone: "phone number",
  location: "location",
  bio: "short bio",
  skills: "skills",
  experience: "work experience",
  resume: "resume",
};

/** Tells a candidate what recruiters can't see yet. */
export const MissingProfileParts = ({ profile, loading }: Pick<DashboardStats, "profile"> & { loading: boolean }) => (
  <KeepHeight id="home-missing-profile" loading={loading} className="empty:hidden">
    {loading ? (
      <Skeleton className="h-full min-h-28 sm:min-h-[4.5rem]" />
    ) : profile?.missing.length ? (
      <Banner title="Recruiters can't find everything about you yet">
        <p>
          Missing: {profile.missing.map((part) => PROFILE_PARTS[part]).join(", ")}.{" "}
          <Link to="/dashboard/profile" className="font-medium underline">
            Complete your profile
          </Link>
        </p>
      </Banner>
    ) : null}
  </KeepHeight>
);

interface ShortListProps<T extends { id: string }> {
  title: string;
  viewAll: string;
  query: { data: T[] | null; loading: boolean; error: string | null; refresh: () => unknown };
  empty: ReactNode;
  renderRow: (item: T) => ReactNode;
}

const ShortList = <T extends { id: string }>({ title, viewAll, query, empty, renderRow }: ShortListProps<T>) => (
  <Card className="h-full">
    <CardHeader className="flex-row items-center justify-between space-y-0">
      <CardTitle>{title}</CardTitle>
      <Button variant="ghost" size="sm" asChild>
        <Link to={viewAll}>
          View All
          <ArrowUpRight />
        </Link>
      </Button>
    </CardHeader>
    <CardContent>
      <KeepHeight id={`home-${title}`} loading={query.loading}>
        {query.loading ? (
          <RowsSkeleton label={`Loading ${title.toLowerCase()}`} />
        ) : query.error ? (
          <ErrorState compact message={query.error} onRetry={query.refresh} />
        ) : !query.data?.length ? (
          empty
        ) : (
          <ul className="divide-y divide-border">
            {query.data.map((item) => (
              <li key={item.id} className="space-y-0.5 py-2.5 first:pt-0 last:pb-0">
                {renderRow(item)}
              </li>
            ))}
          </ul>
        )}
      </KeepHeight>
    </CardContent>
  </Card>
);

/** A candidate's applications, each with what happens next, beside jobs that ask for their skills. */
export const CandidateOverview = () => {
  const applications = useApiQuery({
    key: ["home", "applications"],
    load: async () => (await submissionService.getCandidateSubmissions({ page: 1, limit: SHOWN })).data.submissions,
    failureMessage: "Couldn't load your applications",
  });
  const jobs = useApiQuery({
    key: ["home", "jobs-for-me"],
    load: async () => (await jobService.browseJobs({ page: 1, limit: SHOWN, for_me: true })).data,
    failureMessage: "Couldn't load jobs",
  });

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
      <div className="lg:col-span-3">
        <ShortList
          title="My Applications"
          viewAll="/dashboard/my-submissions"
          query={applications}
          empty={
            <EmptyState
              compact
              icon={FileText}
              title="You haven't applied for a job yet"
              action={
                <Button size="sm" asChild>
                  <Link to="/dashboard/job-search">Find Jobs</Link>
                </Button>
              }
            />
          }
          renderRow={(submission) => {
            const nextStep = getNextStep(submission);
            return (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Link
                    to={`/job/${submission.job_id}`}
                    className="text-sm font-medium text-foreground hover:text-blue-600 hover:underline"
                  >
                    {submission.job?.title}
                  </Link>
                  <StatusBadge kind="submission" value={submission.status} />
                </div>
                <p className="text-xs text-muted-foreground">
                  {[submission.job?.company_name, nextStep && `Next: ${nextStep}`].filter(Boolean).join(" • ")}
                </p>
              </>
            );
          }}
        />
      </div>
      <div className="lg:col-span-2">
        <ShortList
          title="Jobs for You"
          viewAll="/dashboard/job-search?show=for-me"
          query={{ ...jobs, data: jobs.data?.jobs ?? null }}
          empty={
            jobs.data?.needs_skills ? (
              <AddSkillsFirst compact />
            ) : (
              <EmptyState
                compact
                icon={Briefcase}
                title="No open jobs match your skills yet"
                description="Adding more skills to your profile helps."
              />
            )
          }
          renderRow={(job) => (
            <>
              <Link
                to={`/job/${job.id}`}
                className="block text-sm font-medium text-foreground hover:text-blue-600 hover:underline"
              >
                {job.title}
              </Link>
              <p className="text-xs text-muted-foreground">
                {[
                  job.company_name,
                  job.location,
                  (job.salary_min || job.salary_max) &&
                    formatSalaryRange(job.salary_min, job.salary_max, job.salary_currency),
                  formatTimeAgo(job.created_at),
                ]
                  .filter(Boolean)
                  .join(" • ")}
              </p>
            </>
          )}
        />
      </div>
    </div>
  );
};
