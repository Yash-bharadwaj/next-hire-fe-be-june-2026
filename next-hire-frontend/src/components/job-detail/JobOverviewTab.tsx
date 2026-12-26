import { Link } from "react-router-dom";
import { Banner } from "@/components/shared/Banner";
import { Fact, FactGrid } from "@/components/shared/Facts";
import { SectionCard } from "@/components/shared/SectionCard";
import { publicDescription } from "@/lib/jobDescription";
import { useAction } from "@/hooks/useAction";
import { isAllowed } from "@/lib/access";
import { getErrorMessage } from "@/lib/errors";
import { useState } from "react";
import { Bot, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { ExpandableBadgeList } from "@/components/ExpandableBadgeList";
import { ExpandableText } from "@/components/ExpandableText";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatCompactRange, formatDay, formatDateTime, formatPay } from "@/lib/format";
import { recruiterService, type Job } from "@/services/recruiterService";
import type { JobView } from "./jobView";
import { useAccess } from "@/hooks/useAccess";

interface JobOverviewTabProps {
  job: Job;
  view: JobView;
  /** How many people were hired for it. */
  hiredCount: number;
  onChanged: () => void;
}

/** Description, skills, people and key facts of a job. */
export const JobOverviewTab = ({ job, view, hiredCount, onChanged }: JobOverviewTabProps) => {
  const { seesPay } = useAccess();
  const [reestimatingPayRate, setReestimatingPayRate] = useState(false);
  const closing = useAction();
  const handleClose = async () => {
    const messages = { success: "Job closed", failure: "Couldn't close the job" };
    if (await closing.runAndConfirm(() => recruiterService.updateJob(job.id, { status: "closed" }), messages)) {
      onChanged();
    }
  };
  const handleReestimatePayRate = async () => {
    setReestimatingPayRate(true);
    try {
      await recruiterService.reestimateJobPayRate(job.id);
      toast.success("Pay rate estimate updated");
      onChanged();
    } catch (err) {
      toast.error(getErrorMessage(err, "Couldn't estimate pay rate"));
    } finally {
      setReestimatingPayRate(false);
    }
  };

  return (
    <div className="space-y-6">
      {job.status === "active" && job.deadline_passed && (
        <Banner title="The application deadline has passed">
          <p>
            Candidates, vendors and visitors no longer find this job or apply to it.{" "}
            <Link to={`/dashboard/jobs/${job.id}/edit`} className="font-medium underline">
              Set a new deadline
            </Link>
          </p>
        </Banner>
      )}
      {job.status === "active" && hiredCount >= job.positions_available && isAllowed(job, "job.manage") && (
        <Banner
          title={job.positions_available === 1 ? "The opening is filled" : "All openings are filled"}
          action={
            <Button size="sm" variant="outline" loading={closing.busy} onClick={handleClose}>
              Close Job
            </Button>
          }
        >
          <p>The job still takes applications. Close it when you need nobody else.</p>
        </Banner>
      )}
      {/* Job Description */}
      <Card className="card-gradient border-green-200/50 shadow-lg">
        <CardHeader>
          <CardTitle>Job Description</CardTitle>
        </CardHeader>
        <CardContent>
          <ExpandableText
            text={view.jobDescription}
            maxLength={400}
            className="whitespace-pre-line leading-relaxed text-foreground/80"
          />
          {publicDescription(job) && (
            <div className="mt-4 border-t pt-4">
              <h3 className="mb-2 text-sm font-semibold text-foreground">What Candidates and Vendors Read</h3>
              <ExpandableText
                text={publicDescription(job)}
                maxLength={400}
                className="whitespace-pre-line leading-relaxed text-foreground/80"
              />
            </div>
          )}
          {!publicDescription(job) && !job.is_confidential && (
            <Banner title="Candidates and vendors can't see a description yet" className="mt-4">
              <p>
                This one is internal.{" "}
                <Link to={`/dashboard/jobs/${job.id}/edit`} className="font-medium underline">
                  Add an external description
                </Link>
              </p>
            </Banner>
          )}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <SectionCard title="Job Details" tone="blue">
          <FactGrid>
            <Fact label="Experience">{view.experience}</Fact>
            <Fact label={job.job_type === "contract" ? "Bill Rate Range" : "Salary Range"}>{formatPay(job)}</Fact>
            <Fact label="Education">{job.education_requirements}</Fact>
            <Fact label="Openings">{job.positions_available}</Fact>
            <Fact label="Application Deadline">{job.application_deadline && formatDay(job.application_deadline)}</Fact>
            <Fact label="Start Date">{job.start_date && formatDay(job.start_date)}</Fact>
            <Fact label="End Date">{job.end_date && formatDay(job.end_date)}</Fact>
          </FactGrid>
        </SectionCard>
        <SectionCard title="People" tone="purple">
          <FactGrid>
            <Fact label="Primary Recruiter">{view.primaryRecruiterName}</Fact>
            <Fact label="Account Manager">{view.accountManagerName}</Fact>
            <Fact label="Client">{view.endClient}</Fact>
            <Fact label="Client Contact">{view.clientContactName}</Fact>
            <Fact label="Contact Email">
              {view.clientContactEmail && (
                <a href={`mailto:${view.clientContactEmail}`} className="text-blue-600 hover:underline">
                  {view.clientContactEmail}
                </a>
              )}
            </Fact>
            <Fact label="Contact Phone">
              {view.clientContactPhone && (
                <a href={`tel:${view.clientContactPhone}`} className="text-blue-600 hover:underline">
                  {view.clientContactPhone}
                </a>
              )}
            </Fact>
          </FactGrid>
        </SectionCard>
      </div>

      {/* AI Estimated Pay Rate */}
      {seesPay && (
        <Card className="card-gradient border-indigo-200/50 shadow-lg">
          <CardHeader>
            <div className="flex items-center justify-between flex-wrap gap-2">
              <CardTitle className="flex items-center gap-2">
                <Bot className="size-5 text-indigo-600" />
                AI Estimated Pay Rate
              </CardTitle>
              <Button size="sm" variant="outline" onClick={handleReestimatePayRate} loading={reestimatingPayRate}>
                <Sparkles />
                Re-estimate
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {job.ai_estimated_pay_min != null && job.ai_estimated_pay_max != null ? (
              <div className="space-y-2">
                <p className="text-xl font-semibold text-indigo-700">
                  {formatCompactRange(job.ai_estimated_pay_min, job.ai_estimated_pay_max, {
                    suffix: job.ai_estimated_pay_basis === "hourly" ? "/hr" : "/yr",
                    currency: job.ai_estimated_pay_currency || "USD",
                  })}
                </p>
                {job.ai_estimated_pay_rationale && (
                  <p className="text-sm text-muted-foreground">{job.ai_estimated_pay_rationale}</p>
                )}
                {job.ai_estimated_pay_at && (
                  <p className="text-xs text-muted-foreground">Estimated {formatDateTime(job.ai_estimated_pay_at)}</p>
                )}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                No AI estimate yet. New jobs get one automatically - click "Re-estimate" to generate one now.
              </p>
            )}
          </CardContent>
        </Card>
      )}

      {/* Skills Required */}
      <Card className="card-gradient border-blue-200/50 shadow-lg">
        <CardHeader>
          <CardTitle>Skills Required</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            <div>
              <h3 className="font-semibold mb-3 text-foreground/80">Primary Skills</h3>
              <ExpandableBadgeList
                items={view.primarySkills}
                initialCount={8}
                badgeClassName="bg-gradient-to-r from-green-500 to-green-600 text-white shadow-md"
              />
            </div>
            {view.secondarySkills.length > 0 && (
              <div>
                <h3 className="font-semibold mb-3 text-foreground/80">Secondary Skills</h3>
                <ExpandableBadgeList
                  items={view.secondarySkills}
                  initialCount={8}
                  badgeVariant="outline"
                  badgeClassName="border-green-300 text-green-700 hover:bg-green-50"
                />
              </div>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
};
