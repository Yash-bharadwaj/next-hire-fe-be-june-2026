import { ExternalLink, FileUp, UserPlus } from "lucide-react";
import { Link } from "react-router-dom";
import { ScoreBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAction } from "@/hooks/useAction";
import { candidateSearchService, type SimilarCandidate } from "@/services/candidateSearchService";

interface SimilarCandidatesDialogProps {
  file: File;
  similar: SimilarCandidate[];
  /** Not when the email address belongs to one of them. */
  canAdd: boolean;
  /** It is another person after all. */
  onAdd: () => Promise<unknown>;
  onReplaced: () => void;
  onClose: () => void;
}

/** Who the person of an uploaded resume may be already, and what to do with the file. */
export const SimilarCandidatesDialog = ({
  file,
  similar,
  canAdd,
  onAdd,
  onReplaced,
  onClose,
}: SimilarCandidatesDialogProps) => {
  const replacing = useAction();
  const adding = useAction();
  const busy = replacing.busy || adding.busy;

  const handleReplace = async ({ id, name }: SimilarCandidate) => {
    const isDone = await replacing.runAndConfirm(() => candidateSearchService.addResume(id, file, { isMain: true }), {
      success: `${name} has the new resume`,
      failure: "Couldn't replace the resume",
    });
    if (isDone) onReplaced();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>This candidate may be here already</DialogTitle>
          <DialogDescription>
            Nothing is saved yet. Compare {file.name} with{" "}
            {similar.length === 1 ? "this candidate" : "these candidates"}, then decide.
          </DialogDescription>
        </DialogHeader>
        <ul className="space-y-3">
          {similar.map((candidate) => (
            <li key={candidate.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3">
              <div className="min-w-0 flex-1 basis-60 space-y-1 [overflow-wrap:anywhere]">
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    to={`/dashboard/candidates/${candidate.id}`}
                    target="_blank"
                    className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline"
                  >
                    {candidate.name}
                    <ExternalLink className="size-3.5" aria-label="Opens in a new tab" />
                  </Link>
                  <ScoreBadge score={candidate.score} suffix=" match" />
                </div>
                <p className="text-sm text-muted-foreground">
                  {[candidate.candidate_id, candidate.email, candidate.location].filter(Boolean).join(" · ")}
                </p>
                <p className="text-sm text-foreground/80">{candidate.reasons.join(", ")}</p>
              </div>
              <Button variant="outline" size="sm" disabled={busy} onClick={() => void handleReplace(candidate)}>
                <FileUp />
                Replace Resume
              </Button>
            </li>
          ))}
        </ul>
        <p className="text-sm text-muted-foreground">
          Replace Resume makes this file the main resume of the candidate. The details of the candidate stay as they
          are.
        </p>
        <DialogFooter>
          <Button variant="outline" disabled={busy} onClick={onClose}>
            Cancel Upload
          </Button>
          {canAdd && (
            <Button
              disabled={busy}
              loading={adding.busy}
              onClick={() => void adding.runAndConfirm(onAdd, { failure: "Couldn't add the candidate" })}
            >
              {!adding.busy && <UserPlus />}
              Add as Another Person
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
