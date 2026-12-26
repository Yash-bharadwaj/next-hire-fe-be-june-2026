import { useState } from "react";
import { toast } from "sonner";
import { ValueFields } from "@/components/shared/ValueFields";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useAction } from "@/hooks/useAction";
import { CANDIDATE_FIELDS, fieldsFor } from "@/lib/candidateFields";
import { findMissing, toFormValues, toServerValues } from "@/lib/valueForm";
import { candidateSearchService, type CandidateProfile } from "@/services/candidateSearchService";
import { useAccess } from "@/hooks/useAccess";

interface EditCandidateSheetProps {
  candidate: CandidateProfile;
  onClose: () => void;
  onSaved: () => void;
}

export const EditCandidateSheet = ({ candidate, onClose, onSaved }: EditCandidateSheetProps) => {
  const { seesPay } = useAccess();
  const fields = fieldsFor(CANDIDATE_FIELDS, seesPay);
  const [values, setValues] = useState(() => toFormValues(fields, candidate));
  const { busy, runAndConfirm } = useAction();

  const handleSave = async () => {
    const missing = findMissing(fields, values);
    if (missing) {
      toast.error(`${missing.label} is required`);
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
        <div className="flex-1 overflow-y-auto px-6 py-5">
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
