import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FormDialog } from "@/components/shared/FormDialog";
import { Combobox } from "@/components/ui/combobox";
import { Field } from "@/components/shared/Field";
import { useAction } from "@/hooks/useAction";
import { MAX_PAGE_SIZE } from "@/lib/constants";
import { formatRecordNumber } from "@/lib/format";
import type { CandidateProfile, CandidateSubmission } from "@/services/candidateSearchService";
import { recruiterService } from "@/services/recruiterService";

interface SubmitToJobDialogProps {
  candidate: CandidateProfile;
  submissions: CandidateSubmission[];
  onClose: () => void;
  onSubmitted: () => void;
}

export const SubmitToJobDialog = ({ candidate, submissions, onClose, onSubmitted }: SubmitToJobDialogProps) => {
  const [jobId, setJobId] = useState("");
  const { busy, runAndConfirm } = useAction();
  const { data, isLoading, isError } = useQuery({
    queryKey: ["jobs", "active-options"],
    queryFn: async () => (await recruiterService.getJobs({ status: "active", limit: MAX_PAGE_SIZE })).data.jobs,
  });
  const alreadyIn = new Set(submissions.map((submission) => submission.job?.id));
  const jobs = (data ?? []).filter((job) => !alreadyIn.has(job.id));

  const handleSubmit = async () => {
    const submitted = await runAndConfirm(() => recruiterService.sourceCandidates(jobId, [candidate.id]), {
      success: "Candidate added to the job",
      failure: "The candidate could not be added",
    });
    if (submitted) onSubmitted();
  };

  const placeholder = isLoading
    ? "Loading active jobs..."
    : isError
      ? "The jobs could not be loaded"
      : jobs.length === 0
        ? "Already submitted to all active jobs"
        : "Select a job...";

  return (
    <FormDialog
      size="sm"
      title="Submit to Job"
      description={`Add ${candidate.first_name} ${candidate.last_name} to the pipeline of an active job`}
      confirmText="Submit"
      disabled={!jobId}
      busy={busy}
      onConfirm={handleSubmit}
      onClose={onClose}
    >
      <Field label="Job">
        <Combobox
          value={jobId}
          onChange={setJobId}
          disabled={jobs.length === 0}
          placeholder={placeholder}
          options={jobs.map((job) => ({
            value: job.id,
            label: [job.title, job.company_name, formatRecordNumber(job.job_id, job.id)].filter(Boolean).join(" · "),
          }))}
          searchPlaceholder="Search by title, company or number..."
        />
      </Field>
    </FormDialog>
  );
};
