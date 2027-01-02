import { isAllowed } from "@/lib/access";
import { ScoreBadge, ToneBadge } from "@/components/shared/StatusBadge";
import { formatCount, formatYears } from "@/lib/format";
import { EmptyState } from "@/components/shared/States";
import { IconButton } from "@/components/shared/IconButton";
import { useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import {
  closestCenter,
  type CollisionDetection,
  pointerWithin,
  DndContext,
  DragOverlay,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { Plus, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { Submission } from "@/services/submissionService";
import { FINISHED_STATUSES } from "@/lib/status";
import { FUNNEL_STAGES, getFunnelStage, getSubmissionsInStage } from "./stages";

type MoveSubmission = (submissionId: string, stageId: string) => void;

interface CandidateCardProps {
  submission: Submission;
  /** Left out where it can't be moved. */
  onMove?: MoveSubmission;
  /** The copy that follows the pointer while dragging. */
  isLifted?: boolean;
}

const CandidateCard = ({ submission, onMove, isLifted }: CandidateCardProps) => {
  const navigate = useNavigate();
  const { candidate } = submission;
  const name = [candidate?.first_name, candidate?.last_name].filter(Boolean).join(" ") || "Unknown Candidate";

  return (
    <div
      className={`p-3 bg-white rounded-lg border shadow-sm transition-shadow ${
        isLifted ? "border-blue-300 shadow-lg rotate-1" : "border-border hover:shadow-md"
      }`}
    >
      <div className="flex items-start justify-between gap-1 mb-1">
        <button
          type="button"
          className="text-left font-semibold text-sm leading-tight text-blue-600 hover:text-blue-800 hover:underline"
          onClick={() => navigate(`/dashboard/submissions/${submission.id}`)}
        >
          {name}
        </button>
        {submission.ai_score != null ? (
          <ScoreBadge score={submission.ai_score} />
        ) : (
          <ToneBadge tone="gray">No score</ToneBadge>
        )}
      </div>
      <p className="mb-2 text-xs text-muted-foreground">
        {[formatYears(candidate?.experience_years), candidate?.location].filter(Boolean).join(" · ")}
      </p>
      {onMove && (
        <Select value={getFunnelStage(submission.status)} onValueChange={(stageId) => onMove(submission.id, stageId)}>
          <SelectTrigger
            aria-label={`Stage of ${name}`}
            className="h-7 text-xs bg-surface"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {FUNNEL_STAGES.map((stage) => (
              <SelectItem key={stage.id} value={stage.id} className="text-xs">
                {stage.title}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </div>
  );
};

const DraggableCandidateCard = ({ submission, onMove }: Required<Omit<CandidateCardProps, "isLifted">>) => {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: submission.id });
  return (
    <div
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      className={`cursor-grab active:cursor-grabbing touch-none ${isDragging ? "opacity-30" : ""}`}
    >
      <CandidateCard submission={submission} onMove={onMove} />
    </div>
  );
};

const StageDropArea = ({ id, children }: { id: string; children: ReactNode }) => {
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <div
      ref={setNodeRef}
      className={`min-h-[80px] flex-1 space-y-2 px-3 pb-3 rounded-b-lg transition-colors duration-150 ${
        isOver ? "bg-blue-50 ring-2 ring-inset ring-blue-300" : ""
      }`}
    >
      {children}
    </div>
  );
};

/** The stage under the pointer. Going by the middle of a stage would miss the ones with many candidates. */
const underPointer: CollisionDetection = (event) => {
  const hits = pointerWithin(event);
  return hits.length > 0 ? hits : closestCenter(event);
};

interface SourcingFunnelProps {
  submissions: Submission[];
  onMove: MoveSubmission;
  /** Left out for whoever may only look. */
  onAddCandidates?: () => void;
  /** Asks the AI for the missing match scores. */
  onScore: (submissions: Submission[]) => Promise<unknown>;
}

/** A job's candidates by hiring stage. Drag a card, or use its menu, to move it. */
export const SourcingFunnel = ({ submissions, onMove, onAddCandidates, onScore }: SourcingFunnelProps) => {
  const [draggedId, setDraggedId] = useState<string | null>(null);
  // A short drag distance keeps clicks on the card working.
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }));
  const dragged = submissions.find((submission) => submission.id === draggedId);

  const [scoring, setScoring] = useState(false);
  const unscored = submissions.filter(
    ({ ai_score, status }) => ai_score == null && !FINISHED_STATUSES.includes(status),
  );
  const handleScore = async () => {
    setScoring(true);
    await onScore(unscored);
    setScoring(false);
  };

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    setDraggedId(null);
    const submission = submissions.find((item) => item.id === active.id);
    if (!over || !submission || getFunnelStage(submission.status) === over.id) return;
    onMove(submission.id, String(over.id));
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={underPointer}
      onDragStart={({ active }) => setDraggedId(String(active.id))}
      onDragEnd={handleDragEnd}
      onDragCancel={() => setDraggedId(null)}
    >
      {unscored.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
          {formatCount(unscored.length, "candidate")} without a match score
          <Button size="sm" variant="outline" onClick={handleScore} loading={scoring}>
            <Sparkles />
            Get Scores
          </Button>
        </div>
      )}
      <div className="flex gap-4 overflow-x-auto pb-4">
        {FUNNEL_STAGES.map((stage) => {
          const stageSubmissions = getSubmissionsInStage(submissions, stage.id);
          return (
            <Card
              key={stage.id}
              className={`flex min-w-[270px] max-w-[270px] flex-col ${stage.color} border-2 ${stage.border}`}
            >
              <CardHeader className="pb-2 pt-3 px-3">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-xs font-semibold text-foreground/80 uppercase tracking-wide flex items-center gap-2">
                    {stage.title}
                    <Badge variant="secondary">{stageSubmissions.length}</Badge>
                  </CardTitle>
                  {onAddCandidates && (
                    <IconButton label="Add Candidate" icon={Plus} size="icon-xs" onClick={onAddCandidates} />
                  )}
                </div>
              </CardHeader>
              <StageDropArea id={stage.id}>
                {stageSubmissions.map((submission) =>
                  isAllowed(submission, "submission.manage") ? (
                    <DraggableCandidateCard key={submission.id} submission={submission} onMove={onMove} />
                  ) : (
                    <CandidateCard key={submission.id} submission={submission} />
                  ),
                )}
                {stageSubmissions.length === 0 && (
                  <EmptyState
                    compact
                    title="No candidates in this stage"
                    action={
                      <Button size="sm" variant="outline" onClick={onAddCandidates}>
                        <Plus />
                        Add First
                      </Button>
                    }
                  />
                )}
              </StageDropArea>
            </Card>
          );
        })}
      </div>
      <DragOverlay>{dragged && <CandidateCard submission={dragged} isLifted />}</DragOverlay>
    </DndContext>
  );
};
