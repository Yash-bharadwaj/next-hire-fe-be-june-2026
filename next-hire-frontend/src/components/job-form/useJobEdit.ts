import { useEffect, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { EMPTY_JOB_FORM, jobFormSchema, toJobForm, toJobRequest, type JobForm } from "@/components/job-form/jobForm";
import { useClientNumber } from "@/components/job-form/useClientNumber";
import { useAction } from "@/hooks/useAction";
import { useUnsavedParts } from "@/hooks/usePartForms";
import { partsOf, useEditMode } from "@/hooks/useRecordEdit";
import { useAskBeforeLeaving } from "@/hooks/useUnsavedChanges";
import { getFieldErrors } from "@/lib/errors";
import { recruiterService, type Job } from "@/services/recruiterService";

interface UseJobEditOptions {
  job: Job | null | undefined;
  mayEdit: boolean;
  /** Changes on the page that aren't in the form: the profitability of the job. */
  alsoChanged: boolean;
  /** Saves those, and says whether that worked. */
  onSaveOthers: () => Promise<boolean>;
  onCancel: () => void;
  onSaved: () => Promise<unknown>;
  /** Shows the part of the page that has the form. */
  onProblem: () => void;
}

/** Changes a job on its own page: the same as `useRecordEdit`, with the fields of the job form. */
export const useJobEdit = ({
  job,
  mayEdit,
  alsoChanged,
  onSaveOthers,
  onCancel,
  onSaved,
  onProblem,
}: UseJobEditOptions) => {
  const { editing, setEditing } = useEditMode(mayEdit);
  const { busy, run } = useAction();
  const form = useForm<JobForm>({ resolver: zodResolver(jobFormSchema), defaultValues: EMPTY_JOB_FORM });
  const clientNumber = useClientNumber(form, job?.id);
  /** The form as it was opened. Undefined until the job is in it. */
  const [before, setBefore] = useState<string>();

  // Only when editing starts: a note that is added meanwhile loads the job again, which must not undo anything.
  const startOf = editing ? job?.id : undefined;
  const { reset, getValues } = form;
  useEffect(() => {
    if (!startOf || !job) {
      setBefore(undefined);
      return;
    }
    reset(toJobForm(job));
    setBefore(JSON.stringify(getValues()));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startOf, reset, getValues]);

  const isFormChanged = before !== undefined && JSON.stringify(form.watch()) !== before;
  const { hasUnsavedParts, saveParts } = useUnsavedParts();
  const leave = useAskBeforeLeaving(editing && (isFormChanged || alsoChanged || hasUnsavedParts));

  const save = form.handleSubmit(
    async (values) => {
      if (!job || !(await saveParts()) || (alsoChanged && !(await onSaveOthers()))) return;
      if (isFormChanged) {
        const isSaved = await run(
          async () => {
            try {
              await recruiterService.updateJob(job.id, toJobRequest(values));
              return true;
            } catch (error) {
              // Somebody else used the number in the meantime.
              if (getFieldErrors(error).client_job_id) {
                onProblem();
                await clientNumber.checkAgain();
              }
              throw error;
            }
          },
          { success: "Job updated", failure: "Job not updated" },
        );
        if (!isSaved) return;
        await onSaved();
      }
      setEditing(false);
    },
    (errors) => {
      onProblem();
      const [first] = Object.values(errors);
      toast.error(String(first?.message ?? "Check the marked fields"));
    },
  );

  return {
    form,
    clientNumber,
    editing,
    /** The fields have the job's values. */
    isReady: before !== undefined,
    parts: (mayAdd?: boolean) => partsOf({ editing, mayEdit, mayAdd }),
    saving: busy,
    start: () => setEditing(true),
    cancel: () =>
      void leave(() => {
        onCancel();
        setEditing(false);
      }),
    save: () => void save(),
    leave,
  };
};

export type JobEdit = ReturnType<typeof useJobEdit>;
