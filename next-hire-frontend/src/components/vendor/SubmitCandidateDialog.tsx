import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { DatePicker } from "@/components/shared/DatePicker";
import { Field } from "@/components/shared/Field";
import { FormDialog } from "@/components/shared/FormDialog";
import { OptionSelect } from "@/components/shared/OptionSelect";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useAction } from "@/hooks/useAction";
import { useVendorCandidates, VENDOR_JOBS_KEY } from "@/hooks/useVendor";
import { MAX_PAGE_SIZE } from "@/lib/constants";
import { formatFullName, formatYears } from "@/lib/format";
import { vendorService, type Job } from "@/services/vendorService";

const EVERY_CANDIDATE = { page: 1, limit: MAX_PAGE_SIZE };

/** Offers one of the vendor's own candidates for a job. */
export const SubmitCandidateDialog = ({ job, onClose }: { job: Job; onClose: () => void }) => {
  const { candidates, loading } = useVendorCandidates(EVERY_CANDIDATE);
  const [form, setForm] = useState({
    candidateId: "",
    expectedSalary: job.salary_min ? String(job.salary_min) : "",
    availableFrom: "",
    coverLetter: "",
    notes: "",
  });
  const change = (changes: Partial<typeof form>) => setForm((current) => ({ ...current, ...changes }));
  const queryClient = useQueryClient();
  const { busy, runAndConfirm } = useAction();

  const handleSubmit = async () => {
    const submitted = await runAndConfirm(
      () =>
        vendorService.submitCandidate(job.id, {
          candidate_id: form.candidateId,
          cover_letter: form.coverLetter.trim() || undefined,
          notes: form.notes.trim() || undefined,
          expected_salary: form.expectedSalary ? Number(form.expectedSalary) : undefined,
          availability_date: form.availableFrom || undefined,
        }),
      { success: "Candidate submitted", failure: "Couldn't submit candidate" },
    );
    if (!submitted) return;
    onClose();
    await queryClient.invalidateQueries({ queryKey: VENDOR_JOBS_KEY });
  };

  const hasNone = !loading && candidates.length === 0;
  return (
    <FormDialog
      title="Submit Candidate"
      description={`For ${job.title} at ${job.company_name}`}
      confirmText="Submit Candidate"
      size="lg"
      disabled={!form.candidateId}
      busy={busy}
      onConfirm={handleSubmit}
      onClose={onClose}
    >
      <Field
        label="Candidate"
        hint={
          hasNone && (
            <>
              You have no candidates yet.{" "}
              <Link to="/dashboard/vendor/candidates" className="text-blue-600 underline">
                Add one first.
              </Link>
            </>
          )
        }
      >
        <OptionSelect
          value={form.candidateId}
          onChange={(candidateId) => change({ candidateId })}
          disabled={loading || hasNone}
          placeholder={loading ? "Loading candidates..." : hasNone ? "No candidates available" : "Select a candidate"}
          options={candidates.map((candidate) => ({
            value: candidate.id,
            label: [formatFullName(candidate), formatYears(candidate.experience_years)].filter(Boolean).join(" • "),
          }))}
        />
      </Field>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Field label="Expected Salary">
          <Input
            type="number"
            min={0}
            value={form.expectedSalary}
            onChange={(event) => change({ expectedSalary: event.target.value })}
            placeholder="e.g. 120000"
          />
        </Field>
        <Field label="Available From">
          <DatePicker value={form.availableFrom} onChange={(availableFrom) => change({ availableFrom })} />
        </Field>
      </div>
      <Field label="Cover Letter / Summary">
        <Textarea
          rows={4}
          value={form.coverLetter}
          onChange={(event) => change({ coverLetter: event.target.value })}
          placeholder="Why is this candidate a good fit?"
        />
      </Field>
      <Field label="Notes for the Recruiter">
        <Textarea
          rows={3}
          value={form.notes}
          onChange={(event) => change({ notes: event.target.value })}
          placeholder="Anything else the recruiter should know (optional)"
        />
      </Field>
    </FormDialog>
  );
};
