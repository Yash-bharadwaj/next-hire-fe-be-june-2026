import { formatFullName } from "@/lib/format";
import { RowsSkeleton } from "@/components/Skeletons";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FormDialog } from "@/components/shared/FormDialog";
import { OptionSelect } from "@/components/shared/OptionSelect";
import { Field } from "@/components/shared/Field";
import { SearchInput } from "@/components/shared/SearchInput";
import { Button } from "@/components/ui/button";
import { useAction } from "@/hooks/useAction";
import { candidateSearchService, type CandidateProfile } from "@/services/candidateSearchService";
import { recruiterService } from "@/services/recruiterService";

const RESULTS_SHOWN = 8;

interface NewSubmissionDialogProps {
  jobs: { id: string; title: string }[];
  jobsLoading: boolean;
  /** The job that is already chosen when the dialog opens. */
  defaultJobId?: string;
  onClose: () => void;
  onCreated: () => void;
}

const CandidateSummary = ({ candidate }: { candidate: CandidateProfile }) => (
  <div className="min-w-0">
    <p className="truncate text-sm font-medium text-foreground">{formatFullName(candidate)}</p>
    <p className="truncate text-xs text-muted-foreground">{candidate.user?.email}</p>
  </div>
);

const CandidateSearch = ({ onSelect }: { onSelect: (candidate: CandidateProfile) => void }) => {
  const [search, setSearch] = useState("");
  const term = search.trim();
  const { data: candidates, isLoading } = useQuery({
    queryKey: ["candidates", "quick-search", term],
    queryFn: async () =>
      (await candidateSearchService.searchCandidates({ search: term, limit: RESULTS_SHOWN })).data.candidates,
    enabled: term !== "",
  });

  return (
    <div>
      <SearchInput value={search} onChange={setSearch} placeholder="Search candidates by name..." />
      {term && (
        <div className="mt-1 max-h-48 divide-y overflow-y-auto rounded-md border">
          {isLoading ? (
            <RowsSkeleton label="Searching" className="px-2.5" />
          ) : !candidates?.length ? (
            <p className="p-2.5 text-sm text-muted-foreground">No candidates found.</p>
          ) : (
            candidates.map((candidate) => (
              <button
                key={candidate.id}
                type="button"
                onClick={() => onSelect(candidate)}
                className="w-full px-2.5 py-2 text-left hover:bg-surface"
              >
                <CandidateSummary candidate={candidate} />
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
};

/** Adds a candidate to the pipeline of a job. */
export const NewSubmissionDialog = ({
  jobs,
  jobsLoading,
  defaultJobId = "",
  onClose,
  onCreated,
}: NewSubmissionDialogProps) => {
  const [jobId, setJobId] = useState(defaultJobId);
  const [candidate, setCandidate] = useState<CandidateProfile | null>(null);
  const { busy, runAndConfirm } = useAction();

  const handleCreate = async () => {
    if (!candidate) return;
    const created = await runAndConfirm(
      async () => {
        const { data } = await recruiterService.sourceCandidates(jobId, [candidate.id]);
        if (data?.added.length === 0) throw new Error("This candidate is already submitted to that job");
      },
      { success: "Submission created", failure: "Couldn't create the submission" },
    );
    if (created) onCreated();
  };

  return (
    <FormDialog
      title="Create Submission"
      description="Add a candidate to a job's pipeline (status starts at Pipeline)."
      confirmText="Create Submission"
      disabled={!jobId || !candidate}
      busy={busy}
      onConfirm={handleCreate}
      onClose={onClose}
    >
      <Field label="Job">
        <OptionSelect
          value={jobId}
          onChange={setJobId}
          disabled={jobsLoading}
          placeholder={jobsLoading ? "Loading jobs..." : "Select a job"}
          options={jobs.map((job) => ({ value: job.id, label: job.title }))}
        />
      </Field>
      <Field label="Candidate">
        {candidate ? (
          <div className="flex items-center justify-between rounded-md border p-2.5">
            <CandidateSummary candidate={candidate} />
            <Button type="button" variant="ghost" size="sm" onClick={() => setCandidate(null)}>
              Change
            </Button>
          </div>
        ) : (
          <CandidateSearch onSelect={setCandidate} />
        )}
      </Field>
    </FormDialog>
  );
};
