import { useState } from "react";
import { toast } from "sonner";
import { Field } from "@/components/shared/Field";
import { FormDialog } from "@/components/shared/FormDialog";
import { OptionSelect } from "@/components/shared/OptionSelect";
import { ValueFields } from "@/components/shared/ValueFields";
import { useAccess } from "@/hooks/useAccess";
import { useApiQuery } from "@/hooks/useApiQuery";
import { usePlacementManagement } from "@/hooks/usePlacements";
import { MAX_PAGE_SIZE } from "@/lib/constants";
import { formatFullName } from "@/lib/format";
import { changeTerms, newPlacementFields, placementFields } from "@/lib/placementFields";
import { getStatusLabel } from "@/lib/status";
import { findMissing, toFormValues, toServerValues, withoutEmpty, type FormValues } from "@/lib/valueForm";
import { jobService } from "@/services/jobService";
import type { CreatePlacementRequest, Placement, UpdatePlacementRequest } from "@/services/placementService";
import { submissionService } from "@/services/submissionService";
import { getCandidateName } from "./placementReports";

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
  const fields = newPlacementFields(terms);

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
        onChange={(changes) => setTerms((known) => changeTerms(known, changes))}
      />
    </FormDialog>
  );
};

interface EditPlacementDialogProps {
  placement: Placement;
  onClose: () => void;
  onDone: () => void;
}

export const EditPlacementDialog = ({ placement, onClose, onDone }: EditPlacementDialogProps) => {
  const { seesPay } = useAccess();
  // With every field that a choice can bring up.
  const [values, setValues] = useState<FormValues>(() =>
    toFormValues(placementFields({ status: "terminated", placement_type: "contract" }, true), placement),
  );
  const fields = placementFields(values, seesPay);
  const { updatePlacement, loading: saving } = usePlacementManagement();

  const handleSave = async () => {
    const missing = findMissing(fields, values);
    if (missing) {
      toast.error(`${missing.label} is required`);
      return;
    }
    if (await updatePlacement(placement.id, toServerValues(fields, values) as UpdatePlacementRequest)) onDone();
  };

  return (
    <FormDialog
      size="lg"
      title="Edit Placement"
      description={`${placement.placement_id}, ${getCandidateName(placement)}`}
      confirmText="Save Changes"
      busy={saving}
      onConfirm={handleSave}
      onClose={onClose}
    >
      <ValueFields
        fields={fields}
        values={values}
        onChange={(changes) => setValues((known) => changeTerms(known, changes))}
      />
    </FormDialog>
  );
};
