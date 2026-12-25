import { useState } from "react";
import { DatePicker } from "@/components/shared/DatePicker";
import { Field } from "@/components/shared/Field";
import { FormDialog } from "@/components/shared/FormDialog";
import { OptionSelect } from "@/components/shared/OptionSelect";
import { StarRating } from "@/components/shared/StarRating";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useApiQuery } from "@/hooks/useApiQuery";
import { usePlacementManagement } from "@/hooks/usePlacements";
import { MAX_PAGE_SIZE } from "@/lib/constants";
import { formatFullName } from "@/lib/format";
import { getStatusLabel, statusOptions } from "@/lib/status";
import { jobService } from "@/services/jobService";
import type { Placement, PlacementType, WorkArrangement } from "@/services/placementService";
import { submissionService } from "@/services/submissionService";
import { getCandidateName } from "./placementReports";

const NEW_PLACEMENT = {
  job_id: "",
  submission_id: "",
  start_date: "",
  end_date: "",
  salary: "",
  salary_currency: "USD",
  location: "",
  placement_type: "permanent" as PlacementType,
  work_arrangement: "onsite" as WorkArrangement,
  commission_percentage: "",
  notes: "",
};

interface RecordPlacementDialogProps {
  onClose: () => void;
  onDone: () => void;
}

/** Turns a candidate's submission into a placement. */
export const RecordPlacementDialog = ({ onClose, onDone }: RecordPlacementDialogProps) => {
  const [form, setForm] = useState(NEW_PLACEMENT);
  const update = (changes: Partial<typeof form>) => setForm((known) => ({ ...known, ...changes }));
  const { createPlacement, loading: saving } = usePlacementManagement();

  const { data: jobs, loading: jobsLoading } = useApiQuery({
    key: ["jobs", "options"],
    load: async () => (await jobService.getRecruiterJobs({ limit: MAX_PAGE_SIZE })).data.jobs,
    failureMessage: "Couldn't load jobs",
  });
  const { data: submissions, loading: submissionsLoading } = useApiQuery({
    key: ["job", form.job_id, "submission-options"],
    load: async () =>
      (await submissionService.getJobSubmissions(form.job_id, { limit: MAX_PAGE_SIZE })).data.submissions,
    enabled: form.job_id !== "",
    failureMessage: "Couldn't load submissions",
  });

  const submission = submissions?.find(({ id }) => id === form.submission_id);
  const isComplete = submission && form.start_date && form.salary && form.location.trim();

  const candidatePlaceholder = !form.job_id
    ? "Select a job first"
    : submissionsLoading
      ? "Loading submissions..."
      : submissions?.length === 0
        ? "No submissions for this job"
        : "Select a candidate";

  const handleSave = async () => {
    if (!submission) return;
    const created = await createPlacement({
      ...form,
      candidate_id: submission.candidate_id,
      end_date: form.end_date || undefined,
      salary: Number(form.salary),
      salary_currency: form.salary_currency || "USD",
      location: form.location.trim(),
      commission_percentage: form.commission_percentage ? Number(form.commission_percentage) : undefined,
      notes: form.notes.trim() || undefined,
    });
    if (created) onDone();
  };

  return (
    <FormDialog
      size="lg"
      title="Record Placement"
      description="Convert a candidate's submission into a placement. The submission's status will be updated to “Hired”."
      confirmText="Save Placement"
      disabled={!isComplete}
      busy={saving}
      onConfirm={handleSave}
      onClose={onClose}
    >
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Field label="Job" required>
          <OptionSelect
            value={form.job_id}
            onChange={(job_id) =>
              update({
                job_id,
                submission_id: "",
                location: form.location || jobs?.find(({ id }) => id === job_id)?.location || "",
              })
            }
            disabled={jobsLoading}
            placeholder={jobsLoading ? "Loading jobs..." : "Select a job"}
            options={(jobs ?? []).map((job) => ({ value: job.id, label: `${job.title} (${job.job_id})` }))}
          />
        </Field>
        <Field label="Candidate" required>
          <OptionSelect
            value={form.submission_id}
            onChange={(submission_id) => update({ submission_id })}
            disabled={!submissions?.length}
            placeholder={candidatePlaceholder}
            options={(submissions ?? []).map(({ id, candidate, status }) => ({
              value: id,
              label: `${formatFullName(candidate)} (${getStatusLabel("submission", status)})`,
            }))}
          />
        </Field>
        <Field label="Start Date" required>
          <DatePicker value={form.start_date} onChange={(start_date) => update({ start_date })} />
        </Field>
        <Field label="End Date">
          <DatePicker
            value={form.end_date}
            min={form.start_date || undefined}
            onChange={(end_date) => update({ end_date })}
          />
        </Field>
        <Field label="Salary" required>
          <Input
            type="number"
            min="0"
            value={form.salary}
            onChange={(event) => update({ salary: event.target.value })}
          />
        </Field>
        <Field label="Currency">
          <Input
            value={form.salary_currency}
            maxLength={3}
            onChange={(event) => update({ salary_currency: event.target.value.toUpperCase() })}
          />
        </Field>
        <Field label="Location" required className="md:col-span-2">
          <Input value={form.location} onChange={(event) => update({ location: event.target.value })} />
        </Field>
        <Field label="Placement Type">
          <OptionSelect
            value={form.placement_type}
            onChange={(placement_type) => update({ placement_type })}
            options={statusOptions("placementType")}
          />
        </Field>
        <Field label="Work Arrangement">
          <OptionSelect
            value={form.work_arrangement}
            onChange={(work_arrangement) => update({ work_arrangement })}
            options={statusOptions("workArrangement")}
          />
        </Field>
        <Field label="Commission %">
          <Input
            type="number"
            min="0"
            max="100"
            value={form.commission_percentage}
            onChange={(event) => update({ commission_percentage: event.target.value })}
          />
        </Field>
      </div>
      <Field label="Notes">
        <Textarea value={form.notes} onChange={(event) => update({ notes: event.target.value })} rows={3} />
      </Field>
    </FormDialog>
  );
};

interface EditPlacementDialogProps {
  placement: Placement;
  onClose: () => void;
  onDone: () => void;
}

export const EditPlacementDialog = ({ placement, onClose, onDone }: EditPlacementDialogProps) => {
  const [form, setForm] = useState({
    status: placement.status,
    onboarding_status: placement.onboarding_status,
    salary: String(placement.salary ?? ""),
    end_date: placement.end_date?.slice(0, 10) ?? "",
    rating: placement.performance_rating ?? 0,
    notes: placement.notes ?? "",
  });
  const update = (changes: Partial<typeof form>) => setForm((known) => ({ ...known, ...changes }));
  const { updatePlacement, loading: saving } = usePlacementManagement();

  const handleSave = async () => {
    const saved = await updatePlacement(placement.id, {
      status: form.status,
      onboarding_status: form.onboarding_status,
      salary: Number(form.salary),
      end_date: form.end_date || null,
      performance_rating: form.rating || null,
      notes: form.notes.trim() || null,
    });
    if (saved) onDone();
  };

  return (
    <FormDialog
      title="Edit Placement"
      description={`${placement.placement_id}, ${getCandidateName(placement)}`}
      confirmText="Save Changes"
      disabled={!form.salary}
      busy={saving}
      onConfirm={handleSave}
      onClose={onClose}
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Status">
          <OptionSelect
            value={form.status}
            onChange={(status) => update({ status })}
            options={statusOptions("placement")}
          />
        </Field>
        <Field label="Onboarding Status">
          <OptionSelect
            value={form.onboarding_status}
            onChange={(onboarding_status) => update({ onboarding_status })}
            options={statusOptions("onboarding")}
          />
        </Field>
        <Field label={`Salary (${placement.salary_currency || "USD"})`} required>
          <Input
            type="number"
            min="0"
            value={form.salary}
            onChange={(event) => update({ salary: event.target.value })}
          />
        </Field>
        <Field label="End Date">
          <DatePicker value={form.end_date} onChange={(end_date) => update({ end_date })} />
        </Field>
        <Field label="Performance Rating">
          <StarRating value={form.rating} onChange={(rating) => update({ rating })} />
        </Field>
      </div>
      <Field label="Notes">
        <Textarea value={form.notes} onChange={(event) => update({ notes: event.target.value })} rows={3} />
      </Field>
    </FormDialog>
  );
};
