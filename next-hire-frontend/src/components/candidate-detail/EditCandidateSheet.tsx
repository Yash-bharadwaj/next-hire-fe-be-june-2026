import { useState } from "react";
import { toast } from "sonner";
import { Banner } from "@/components/shared/Banner";
import { ValueFields } from "@/components/shared/ValueFields";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useAction } from "@/hooks/useAction";
import { editFieldsOf, fieldsFor, isDraft, missingOn } from "@/lib/candidateFields";
import { findProblem, toFormValues, toServerValues } from "@/lib/valueForm";
import { candidateSearchService, type CandidateProfile } from "@/services/candidateSearchService";
import { useAccess } from "@/hooks/useAccess";

interface EditCandidateSheetProps {
  candidate: CandidateProfile;
  onClose: () => void;
  onSaved: () => void;
}

export const EditCandidateSheet = ({ candidate, onClose, onSaved }: EditCandidateSheetProps) => {
  const { seesPay } = useAccess();
  const fields = fieldsFor(editFieldsOf(candidate), seesPay);
  const [values, setValues] = useState(() => toFormValues(fields, candidate));
  const { busy, runAndConfirm } = useAction();

  const handleSave = async () => {
    const problem = findProblem(fields, values, candidate);
    if (problem) {
      toast.error(problem);
      return;
    }
    const saved = await runAndConfirm(
      () => candidateSearchService.updateCandidate(candidate.id, toServerValues(fields, values)),
      { success: "Candidate updated", failure: "Couldn't save changes" },
    );
    if (saved) onSaved();
  };

  return (
    <Sheet open onOpenChange={onClose}>
      <SheetContent side="right" className="flex w-full flex-col p-0 sm:max-w-lg">
        <SheetHeader className="border-b px-6 py-4">
          <SheetTitle>Edit Candidate Profile</SheetTitle>
          <SheetDescription>What recruiters see and search for this person.</SheetDescription>
        </SheetHeader>
        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {isDraft(candidate) && (
            <Banner tone="warning" title="This is a draft">
              The resume doesn't say: {missingOn(candidate).join(", ")}. Fill in what you know. It stays a draft until
              it has an email address.
            </Banner>
          )}
          <ValueFields
            fields={fields}
            values={values}
            onChange={(changes) => setValues((known) => ({ ...known, ...changes }))}
          />
        </div>
        <SheetFooter className="gap-2 border-t px-6 py-3">
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={handleSave} loading={busy}>
            Save Changes
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
};
