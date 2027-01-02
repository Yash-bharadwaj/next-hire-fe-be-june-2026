import { useState } from "react";
import { toast } from "sonner";
import { Field } from "@/components/shared/Field";
import { FormDialog } from "@/components/shared/FormDialog";
import { OptionSelect } from "@/components/shared/OptionSelect";
import { ValueFields } from "@/components/shared/ValueFields";
import { useApiQuery } from "@/hooks/useApiQuery";
import { usePlacementManagement, usePlacementTypes } from "@/hooks/usePlacements";
import { MAX_PAGE_SIZE } from "@/lib/constants";
import { formatFullName } from "@/lib/format";
import { changeTerms, newPlacementFields } from "@/lib/placementFields";
import { getStatusLabel } from "@/lib/status";
import { findMissing, toFormValues, toServerValues, withoutEmpty } from "@/lib/valueForm";
import { jobService } from "@/services/jobService";
import type { CreatePlacementRequest } from "@/services/placementService";
import { submissionService } from "@/services/submissionService";

const NEW_TERMS = { placement_type: "permanent", work_arrangement: "onsite" };

interface RecordPlacementDialogProps {
  onClose: () => void;
  onDone: () => void;
}

/** Turns a candidate's submission into a placement. */
export const RecordPlacementDialog = ({ onClose, onDone }: RecordPlacementDialogProps) => {
  const [jobId, setJobId] = useState("");
  const [submissionId, setSubmissionId] = useState("");
  const [terms, setTerms] = useState(() => toFormValues(newPlacementFields({}), NEW_TERMS));
  const { createPlacement, loading: saving } = usePlacementManagement();
  const types = usePlacementTypes().data ?? undefined;
  const fields = newPlacementFields(terms, types);

  const { data: jobs, loading: jobsLoading } = useApiQuery({
    key: ["jobs", "options"],
    load: async () => (await jobService.getRecruiterJobs({ limit: MAX_PAGE_SIZE })).data.jobs,
    failureMessage: "Couldn't load jobs",
  });
  const { data: submissions, loading: submissionsLoading } = useApiQuery({
    key: ["job", jobId, "submission-options"],
    load: async () => (await submissionService.getJobSubmissions(jobId, { limit: MAX_PAGE_SIZE })).data.submissions,
    enabled: jobId !== "",
    failureMessage: "Couldn't load submissions",
  });
  const submission = submissions?.find(({ id }) => id === submissionId);

  const candidatePlaceholder = !jobId
    ? "Select a job first"
    : submissionsLoading
      ? "Loading submissions..."
      : submissions?.length === 0
        ? "No submissions for this job"
        : "Select a candidate";

  /** The job says where and in which currency, until someone changes that. */
  const chooseJob = (id: string) => {
    const job = jobs?.find((one) => one.id === id);
    setJobId(id);
    setSubmissionId("");
    setTerms((known) => ({
      ...known,
      location: known.location || (job?.location ?? ""),
      salary_currency: job?.salary_currency ?? known.salary_currency,
    }));
  };

  const handleSave = async () => {
    if (!submission) return;
    const missing = findMissing(fields, terms);
    if (missing) {
      toast.error(`${missing.label} is required`);
      return;
    }
    const created = await createPlacement({
      job_id: jobId,
      submission_id: submission.id,
      candidate_id: submission.candidate_id,
      ...withoutEmpty(toServerValues(fields, terms)),
    } as unknown as CreatePlacementRequest);
    if (created) onDone();
  };

  return (
    <FormDialog
      size="lg"
      title="Record Placement"
      description="Convert a candidate's submission into a placement. The submission's status will be updated to “Hired”."
      confirmText="Save Placement"
      disabled={!submission}
      busy={saving}
      onConfirm={handleSave}
      onClose={onClose}
    >
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <Field label="Job" required>
          <OptionSelect
            value={jobId}
            onChange={chooseJob}
            disabled={jobsLoading}
            placeholder={jobsLoading ? "Loading jobs..." : "Select a job"}
            options={(jobs ?? []).map((job) => ({ value: job.id, label: `${job.title} (${job.job_id})` }))}
          />
        </Field>
        <Field label="Candidate" required>
          <OptionSelect
            value={submissionId}
            onChange={setSubmissionId}
            disabled={!submissions?.length}
            placeholder={candidatePlaceholder}
            options={(submissions ?? []).map(({ id, candidate, status }) => ({
              value: id,
              label: `${formatFullName(candidate)} (${getStatusLabel("submission", status)})`,
            }))}
          />
        </Field>
      </div>
      <ValueFields
        fields={fields}
        values={terms}
        onChange={(changes) => setTerms((known) => changeTerms(known, changes, types))}
      />
    </FormDialog>
  );
};
