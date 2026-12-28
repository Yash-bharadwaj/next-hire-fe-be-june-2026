import { useState } from "react";
import { Sparkles } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { More } from "@/components/automation/More";
import { RowsSkeleton } from "@/components/Skeletons";
import { Field } from "@/components/shared/Field";
import { hasEstimate, PayEstimate, type EstimatedPay } from "@/components/jobs/PayEstimate";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { useAction } from "@/hooks/useAction";
import { useDebounced } from "@/hooks/useDebounced";
import { jobService } from "@/services/jobService";
import { recruiterService } from "@/services/recruiterService";

const PLACES = [
  "job_title",
  "job_type",
  "location",
  "currency",
  "skills",
  "experience_level",
  "work_schedule",
  "job_description",
];

/** The jobs to choose from: the newest first, and those that fit what is typed. */
const useJobOptions = (search: string, isNeeded: boolean) =>
  useQuery({
    queryKey: ["pay-rate-jobs", search],
    queryFn: async () => (await jobService.getRecruiterJobs({ search: search || undefined, limit: 20 })).data.jobs,
    enabled: isNeeded,
    placeholderData: (known) => known,
  });

interface PayRateDialogProps {
  /** Left out where somebody still has to choose the job. */
  job?: { id: string; title: string } & EstimatedPay;
  onEstimated: () => void;
  onClose: () => void;
}

/** The AI Pay Rate agent: estimates what one job pays, with the prompt of whoever asks. */
export const PayRateDialog = ({ job: given, onEstimated, onClose }: PayRateDialogProps) => {
  const [chosenId, setChosenId] = useState(given?.id ?? "");
  const [typed, setTyped] = useState("");
  const [estimate, setEstimate] = useState<EstimatedPay | undefined>(given);
  const [draft, setDraft] = useState<string>();
  const { busy, run } = useAction();
  const jobs = useJobOptions(useDebounced(typed, 300), !given);
  const prompt = useQuery({
    queryKey: ["pay-rate-prompt"],
    queryFn: async () => (await recruiterService.getPayRatePrompt()).data,
  });
  const text = draft ?? prompt.data?.prompt ?? "";
  const isChanged = !!prompt.data && text.trim() !== prompt.data.prompt.trim();

  const choose = (id: string) => {
    setChosenId(id);
    setEstimate(jobs.data?.find((job) => job.id === id));
  };

  const handleEstimate = async () => {
    const result = await run(
      async () => {
        // The estimate is made with the prompt that is saved, so what somebody changed comes first.
        if (isChanged) {
          await recruiterService.updatePayRatePrompt(text.trim());
          await prompt.refetch();
          setDraft(undefined);
        }
        return (await recruiterService.reestimateJobPayRate(chosenId)).data;
      },
      { success: "Pay rate estimated", failure: "Couldn't estimate the pay rate" },
    );
    if (!result) return;
    setEstimate((known) => ({ ...known, ...result }));
    onEstimated();
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>AI Pay Rate</DialogTitle>
          <DialogDescription>
            {given
              ? `Estimates what ${given.title} pays, from its place, skills and experience.`
              : "Choose a job, and the AI estimates what it pays, from its place, skills and experience."}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          {!given && (
            <Field label="Job" required>
              <Combobox
                options={(jobs.data ?? []).map(({ id, title, job_id, company_name }) => ({
                  value: id,
                  label: `${title}, ${company_name} (${job_id})`,
                  shortLabel: title,
                }))}
                value={chosenId}
                onChange={choose}
                onSearch={setTyped}
                loading={jobs.isLoading}
                placeholder="Select job"
                searchPlaceholder="Search job..."
                emptyText="No job found."
              />
            </Field>
          )}
          {estimate && hasEstimate(estimate) && (
            <div role="status" className="rounded-lg border border-indigo-200 bg-indigo-50/50 p-4">
              <PayEstimate job={estimate} />
            </div>
          )}
          <More title="Prompt">
            {prompt.isLoading ? (
              <RowsSkeleton label="Loading prompt" />
            ) : (
              <>
                <Textarea
                  aria-label="Prompt"
                  value={text}
                  onChange={({ target }) => setDraft(target.value)}
                  className="min-h-[180px] font-mono text-sm"
                />
                <p className="text-xs text-muted-foreground">
                  This is your own prompt, and it is saved when you estimate. It also works for each new job. These are
                  filled in from the job: {PLACES.map((name) => `{{${name}}}`).join(", ")}.
                </p>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={text === prompt.data?.default}
                  onClick={() => setDraft(prompt.data?.default)}
                >
                  Reset to Default
                </Button>
              </>
            )}
          </More>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
          <Button onClick={handleEstimate} loading={busy} disabled={busy || !chosenId || !text.trim()}>
            {!busy && <Sparkles />}
            {estimate && hasEstimate(estimate) ? "Estimate Again" : "Estimate Pay Rate"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
