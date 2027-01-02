import { editLink } from "@/lib/editLink";
import { Link } from "react-router-dom";
import { RecordAgentsCard } from "@/components/automation/reports/RecordAgentsCard";
import type { RecordAgents } from "@/components/automation/reports/useRecordAgents";
import { Banner } from "@/components/shared/Banner";
import { Fact, FactGrid } from "@/components/shared/Facts";
import { SectionCard } from "@/components/shared/SectionCard";
import { JobSkillLists } from "@/components/jobs/JobFacts";
import { publicDescription } from "@/lib/jobDescription";
import { useAction } from "@/hooks/useAction";
import { isAllowed } from "@/lib/access";
import { getErrorMessage } from "@/lib/errors";
import { toastWithUndo } from "@/lib/toastWithUndo";
import { useState, type ReactNode } from "react";
import { Bot, FileText, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { ExpandableText } from "@/components/ExpandableText";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { hasEstimate, PayEstimate } from "@/components/jobs/PayEstimate";
import { formatDay, formatPay } from "@/lib/format";
import { recruiterService, type Job } from "@/services/recruiterService";
import type { JobView } from "./jobView";
import { useAccess } from "@/hooks/useAccess";

/** An answer with such a name is a text for the job itself. */
const IS_DESCRIPTION = /description|posting|advert/i;

interface JobOverviewTabProps {
  job: Job;
  view: JobView;
  /** How many people were hired for it. */
  hiredCount: number;
  agents: RecordAgents;
  onChanged: () => void;
  /** The fields, while the job is changed. They take the place of what shows them. */
  fields?: ReactNode;
}

/** Description, skills, people and key facts of a job. */
export const JobOverviewTab = ({ job, view, hiredCount, agents, onChanged, fields }: JobOverviewTabProps) => {
  const { seesPay } = useAccess();
  const [reestimatingPayRate, setReestimatingPayRate] = useState(false);
  const closing = useAction();
  const handleClose = async () => {
    const messages = { success: "Job closed", failure: "Couldn't close the job" };
    if (await closing.runAndConfirm(() => recruiterService.updateJob(job.id, { status: "closed" }), messages)) {
      onChanged();
    }
  };
  /** What an agent wrote becomes the description that candidates and vendors read. */
  const describing = useAction();
  const setDescription = async (text: string) => {
    const before = publicDescription(job);
    const save = async (external_description: string) => {
      const update = () => recruiterService.updateJob(job.id, { external_description });
      const isSaved = await describing.runAndConfirm(update, { failure: "Couldn't change the external description" });
      if (isSaved) onChanged();
      return isSaved;
    };
    if (await save(text)) toastWithUndo("External description changed", () => save(before));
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
            <Link to={editLink(`/dashboard/jobs/${job.id}`)} className="font-medium underline">
              Set a new deadline
            </Link>
          </p>
        </Banner>
      )}
      {!fields && job.status === "active" && hiredCount >= job.positions_available && isAllowed(job, "job.manage") && (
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
      {fields ?? (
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
                  <Link to={editLink(`/dashboard/jobs/${job.id}`)} className="font-medium underline">
                    Add an external description
                  </Link>
                </p>
              </Banner>
            )}
          </CardContent>
        </Card>
      )}

      <RecordAgentsCard
        agents={agents}
        actionsFor={({ name, value }) =>
          value &&
          IS_DESCRIPTION.test(name) &&
          value !== publicDescription(job) &&
          isAllowed(job, "job.manage") && (
            <Button size="sm" variant="outline" loading={describing.busy} onClick={() => void setDescription(value)}>
              <FileText />
              Use as External Description
            </Button>
          )
        }
      />

      {!fields && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <SectionCard title="Job Details" tone="blue">
            <FactGrid>
              <Fact label="Experience">{view.experience}</Fact>
              <Fact label={job.job_type === "contract" ? "Bill Rate Range" : "Salary Range"}>{formatPay(job)}</Fact>
              <Fact label="Education">{job.education_requirements}</Fact>
              <Fact label="Client Job ID">{job.client_job_id}</Fact>
              <Fact label="Tax Terms">{job.tax_terms}</Fact>
              <Fact label="Payment Terms">{job.payment_terms}</Fact>
              <Fact label="Spoken Languages">{job.spoken_languages}</Fact>
              <Fact label="Required Documents">{job.documents_required?.join(", ")}</Fact>
              <Fact label="Openings">{job.positions_available}</Fact>
              <Fact label="Application Deadline">
                {job.application_deadline && formatDay(job.application_deadline)}
              </Fact>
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
      )}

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
                {hasEstimate(job) ? "Estimate Again" : "Estimate Pay Rate"}
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {hasEstimate(job) ? (
              <PayEstimate job={job} />
            ) : (
              <p className="text-sm text-muted-foreground">No estimate yet.</p>
            )}
          </CardContent>
        </Card>
      )}

      {!fields && view.primarySkills.length + view.secondarySkills.length > 0 && (
        <Card className="card-gradient border-blue-200/50 shadow-lg">
          <CardHeader>
            <CardTitle>Skills</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <JobSkillLists job={{ required_skills: view.primarySkills, preferred_skills: view.secondarySkills }} />
          </CardContent>
        </Card>
      )}
    </div>
  );
};
