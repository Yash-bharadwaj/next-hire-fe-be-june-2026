import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Field } from "@/components/shared/Field";
import { OptionSelect } from "@/components/shared/OptionSelect";
import { ErrorState } from "@/components/shared/States";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { getErrorMessage } from "@/lib/errors";
import { toOptions } from "@/lib/automations";
import { automationService, type Catalogue, type StepPart } from "@/services/automationService";
import type { FileFormat, Paper } from "@/services/templateService";
import { PageActions } from "./PageActions";
import { PagePreview } from "./PagePreview";

interface PageDialogProps {
  runId: string;
  stepId: string;
  part: StepPart;
  title: string;
  /** The paper it was made for. Left out for an email. */
  paper?: Paper;
  catalogue: Catalogue;
  onClose: () => void;
}

/** A finished email or document exactly as it was sent, to read, print or download. */
export const PageDialog = ({ runId, stepId, part, title, paper, catalogue, onClose }: PageDialogProps) => {
  const [chosen, setChosen] = useState(paper);
  const { paper_sizes, paper_directions } = catalogue.choices;
  const getFile = (format: FileFormat) => automationService.getStepFile(runId, stepId, part, format, chosen);
  const {
    data: html,
    error,
    refetch,
  } = useQuery({
    queryKey: ["automations", "step-page", stepId, part, chosen],
    queryFn: async () => (await getFile("html")).text(),
    placeholderData: keepPreviousData,
  });

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent size="xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {paper ? "Choose the paper, then print or download it." : "This is what the person receives."}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap items-end justify-between gap-3">
          {chosen && (
            <div className="grid flex-1 basis-72 grid-cols-2 gap-3 sm:max-w-sm">
              <Field label="Paper">
                <OptionSelect
                  value={chosen.size}
                  onChange={(size) => setChosen({ ...chosen, size })}
                  options={toOptions(paper_sizes)}
                />
              </Field>
              <Field label="Direction">
                <OptionSelect
                  value={chosen.direction}
                  onChange={(direction) => setChosen({ ...chosen, direction })}
                  options={toOptions(paper_directions)}
                />
              </Field>
            </div>
          )}
          <PageActions title={title} getFile={getFile} disabled={!html} />
        </div>
        {error ? (
          <ErrorState compact message={getErrorMessage(error, "Couldn't load the page")} onRetry={() => refetch()} />
        ) : html === undefined ? (
          <Skeleton className="h-[30rem] w-full" />
        ) : (
          <PagePreview html={html} title={title} className="h-[55vh]" />
        )}
      </DialogContent>
    </Dialog>
  );
};
