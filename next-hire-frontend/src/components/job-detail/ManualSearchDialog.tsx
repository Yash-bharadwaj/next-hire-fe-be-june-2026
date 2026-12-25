import { getErrorMessage } from "@/lib/errors";
import { Label } from "@/components/ui/label";
import { Field } from "@/components/shared/Field";
import { DatePicker } from "@/components/shared/DatePicker";
import { EmptyState, ErrorState } from "@/components/shared/States";
import { formatDate } from "@/lib/format";
import { ToneBadge, ScoreBadge } from "@/components/shared/StatusBadge";
import { useMemo, useState } from "react";
import { Search, UserPlus, Users } from "lucide-react";
import { toast } from "sonner";
import { RowsSkeleton } from "@/components/Skeletons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Slider } from "@/components/ui/slider";
import { useApiQuery } from "@/hooks/useApiQuery";
import { candidateSearchService } from "@/services/candidateSearchService";
import { recruiterService } from "@/services/recruiterService";

const ANY_SCORE: [number, number] = [0, 100];

interface ManualSearchDialogProps {
  jobId: string;
  jobTitle: string;
  /** Candidates already in this job's funnel. They can't be picked again. */
  sourcedCandidateIds: Set<string>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAdded: () => void;
}

/** AI-ranked candidates for a job, to pick from and add to its funnel. */
export const ManualSearchDialog = ({
  jobId,
  jobTitle,
  sourcedCandidateIds,
  open,
  onOpenChange,
  onAdded,
}: ManualSearchDialogProps) => {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [scoreRange, setScoreRange] = useState(ANY_SCORE);
  const [location, setLocation] = useState("");
  const [updatedAfter, setUpdatedAfter] = useState("");
  const [adding, setAdding] = useState(false);

  const { data, loading, error, refresh } = useApiQuery({
    key: ["job-matches", jobId],
    load: async () => (await candidateSearchService.matchCandidatesForJob(jobId)).data?.candidates ?? [],
    enabled: open,
    failureMessage: "Couldn't load candidates",
  });

  const visibleCandidates = useMemo(() => {
    const place = location.trim().toLowerCase();
    return (data ?? []).filter((candidate) => {
      const score = candidate.matchScore ?? 0;
      if (score < scoreRange[0] || score > scoreRange[1]) return false;
      if (place && !candidate.location?.toLowerCase().includes(place)) return false;
      return !updatedAfter || new Date(candidate.updated_at || candidate.created_at) >= new Date(updatedAfter);
    });
  }, [data, scoreRange, location, updatedAfter]);

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) setSelectedIds(new Set());
    onOpenChange(nextOpen);
  };

  const toggleCandidate = (candidateId: string) =>
    setSelectedIds((current) => {
      const next = new Set(current);
      if (!next.delete(candidateId)) next.add(candidateId);
      return next;
    });

  const handleAdd = async () => {
    setAdding(true);
    try {
      // Keep the match scores just worked out, so they aren't calculated again.
      const scores: Record<string, number> = {};
      for (const { id, matchScore } of data ?? []) {
        if (selectedIds.has(id) && typeof matchScore === "number") scores[id] = matchScore;
      }
      const response = await recruiterService.sourceCandidates(jobId, [...selectedIds], scores);
      const { added = [], skipped = [] } = response.data ?? {};
      if (added.length === 0) {
        toast.error("The selected candidates are already in this job's sourcing funnel.");
      } else {
        const alreadyThere = skipped.length > 0 ? ` ${skipped.length} were already there.` : "";
        toast.success(`${added.length} added to the sourcing funnel.${alreadyThere}`);
      }
      handleOpenChange(false);
      onAdded();
    } catch (err) {
      toast.error(getErrorMessage(err, "Couldn't add candidates"));
    } finally {
      setAdding(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent size="xl" className="flex flex-col p-0">
        <DialogHeader className="px-6 pt-6 pb-4 border-b">
          <DialogTitle className="flex items-center gap-2 text-base">
            <Search className="size-5 text-green-600" />
            Manual Search — Candidates for <span className="text-green-700 font-semibold">{jobTitle}</span>
          </DialogTitle>
          <DialogDescription>Search all candidates and submit the ones that fit.</DialogDescription>
        </DialogHeader>

        {/* Filters */}
        <div className="px-6 py-4 border-b bg-surface">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Match Score Slider */}
            <div>
              <Label className="mb-3 block text-foreground/80">
                Match Score: {scoreRange[0]}% – {scoreRange[1]}%
              </Label>
              <Slider
                min={0}
                max={100}
                step={5}
                value={scoreRange}
                onValueChange={(v) => setScoreRange(v as [number, number])}
                className="w-full"
              />
            </div>
            {/* Location */}
            <Field label="Location" htmlFor="match-location">
              <Input
                id="match-location"
                placeholder="Filter by location..."
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className="h-8 text-sm"
              />
            </Field>
            {/* Resume Updated */}
            <Field label="Resume Updated After" htmlFor="match-updated">
              <DatePicker id="match-updated" value={updatedAfter} onChange={setUpdatedAfter} />
            </Field>
          </div>
          <div className="flex items-center justify-between mt-3">
            <span className="text-xs text-muted-foreground">
              {visibleCandidates.length} candidate{visibleCandidates.length !== 1 ? "s" : ""} shown
              {selectedIds.size > 0 && (
                <span className="ml-2 text-green-700 font-semibold">• {selectedIds.size} selected</span>
              )}
            </span>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setScoreRange(ANY_SCORE);
                setLocation("");
                setUpdatedAfter("");
              }}
              className="h-7"
            >
              Clear Filters
            </Button>
          </div>
        </div>

        {/* Results */}
        <ScrollArea className="flex-1 min-h-0 px-6">
          {loading ? (
            <div className="py-6">
              <p className="mb-4 text-center text-sm text-muted-foreground">AI is ranking candidates by match…</p>
              <RowsSkeleton label="Ranking candidates" rows={5} />
            </div>
          ) : error ? (
            <ErrorState message={error} onRetry={refresh} />
          ) : visibleCandidates.length === 0 ? (
            <EmptyState compact icon={Users} title="No candidates match the current filters" />
          ) : (
            <div className="space-y-3 py-4">
              {visibleCandidates.map((c) => {
                const isAlreadySourced = sourcedCandidateIds.has(c.id);
                return (
                  <div
                    key={c.id}
                    onClick={() => !isAlreadySourced && toggleCandidate(c.id)}
                    className={`flex items-start gap-3 p-4 border rounded-lg transition-all ${
                      isAlreadySourced
                        ? "border-border bg-surface opacity-70 cursor-not-allowed"
                        : selectedIds.has(c.id)
                          ? "border-green-400 bg-green-50 shadow-sm cursor-pointer"
                          : "border-border hover:border-input hover:bg-surface cursor-pointer"
                    }`}
                  >
                    <Checkbox
                      checked={selectedIds.has(c.id)}
                      disabled={isAlreadySourced}
                      onCheckedChange={() => toggleCandidate(c.id)}
                      className="mt-1 flex-shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-semibold text-foreground text-sm">
                            {c.first_name} {c.last_name}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {c.location || "—"} • {c.experience_years != null ? `${c.experience_years} yrs exp` : "—"}
                          </p>
                        </div>
                        <div className="flex flex-col items-end gap-1 flex-shrink-0">
                          {isAlreadySourced ? (
                            <ToneBadge tone="blue">Already in pipeline</ToneBadge>
                          ) : (
                            <ScoreBadge score={c.matchScore ?? 0} suffix=" match" />
                          )}
                          <span className="text-xs text-muted-foreground">
                            Updated {c.updated_at ? formatDate(c.updated_at) : "—"}
                          </span>
                        </div>
                      </div>
                      {c.matchReasoning && (
                        <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{c.matchReasoning}</p>
                      )}
                      {c.skills && c.skills.length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-2">
                          {c.skills.slice(0, 5).map((skill: string, i: number) => (
                            <Badge key={i} variant="secondary">
                              {skill}
                            </Badge>
                          ))}
                          {c.skills.length > 5 && <Badge variant="secondary">+{c.skills.length - 5}</Badge>}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </ScrollArea>

        {/* Footer */}
        <DialogFooter className="border-t bg-surface px-6 py-4">
          <Button variant="outline" onClick={() => handleOpenChange(false)}>
            Cancel
          </Button>
          <Button disabled={selectedIds.size === 0} onClick={handleAdd} loading={adding}>
            <UserPlus />
            Add {selectedIds.size > 0 ? `${selectedIds.size} ` : ""}to Sourcing Funnel
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
