import { EmptyState } from "@/components/shared/States";
import { IconButton } from "@/components/shared/IconButton";
import { ScoreBadge } from "@/components/shared/StatusBadge";
import { RowActionsTrigger } from "@/components/ActionsMenuTrigger";
import { SoonMenuItem } from "@/components/SoonMenuItem";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Users, Plus, Mail, Phone, Eye, GripVertical } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useState } from "react";

interface Candidate {
  id: number;
  name: string;
  email: string;
  phone?: string;
  score: number;
  experience: string;
  location: string;
  notes?: string;
  lastContact?: string;
}

interface KanbanColumnProps {
  id: string;
  title: string;
  count: number;
  color: string;
  candidates: Candidate[];
  onAddCandidate: (stageId: string) => void;
  onMoveCandidate: (candidateId: number, newStage: string) => void;
}

export function KanbanColumn({
  id,
  title,
  count,
  color,
  candidates,
  onAddCandidate,
  onMoveCandidate,
}: KanbanColumnProps) {
  const [draggedOver, setDraggedOver] = useState(false);

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setDraggedOver(true);
  };

  const handleDragLeave = () => {
    setDraggedOver(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDraggedOver(false);
    const candidateId = parseInt(e.dataTransfer.getData("candidateId"));
    const sourceStage = e.dataTransfer.getData("sourceStage");

    if (sourceStage !== id) {
      onMoveCandidate(candidateId, id);
    }
  };

  const handleDragStart = (e: React.DragEvent, candidate: Candidate) => {
    e.dataTransfer.setData("candidateId", candidate.id.toString());
    e.dataTransfer.setData("sourceStage", id);
  };

  return (
    <Card
      className={`min-w-[320px] ${color} border-l-4 ${
        id === "sourced"
          ? "border-l-gray-400"
          : id === "screening"
            ? "border-l-blue-500"
            : id === "submitted"
              ? "border-l-purple-500"
              : id === "interview"
                ? "border-l-yellow-500"
                : "border-l-green-500"
      } ${draggedOver ? "ring-2 ring-blue-300 bg-blue-50/50" : ""}`}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="text-sm font-medium flex items-center gap-2">
            {title}
            <Badge variant="secondary" className="bg-white/80">
              {count}
            </Badge>
          </CardTitle>
          <IconButton label="Add" icon={Plus} size="icon-xs" onClick={() => onAddCandidate(id)} />
        </div>
      </CardHeader>

      <CardContent className="space-y-3 max-h-[600px] overflow-y-auto">
        {candidates.map((candidate) => (
          <Card
            key={candidate.id}
            className="bg-white shadow-sm hover:shadow-md transition-all cursor-move group"
            draggable
            onDragStart={(e) => handleDragStart(e, candidate)}
          >
            <CardContent className="p-4">
              <div className="flex items-start justify-between mb-2">
                <div className="flex items-start gap-2 flex-1">
                  <GripVertical className="size-4 text-muted-foreground/70 mt-1 opacity-0 group-hover:opacity-100 transition-opacity" />
                  <div className="flex-1">
                    <p className="font-medium text-sm text-foreground">{candidate.name}</p>
                    <p className="text-xs text-muted-foreground mt-1">
                      {candidate.experience} • {candidate.location}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <ScoreBadge score={candidate.score} />
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <RowActionsTrigger className="opacity-0 focus:opacity-100 group-hover:opacity-100 data-[state=open]:opacity-100" />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <SoonMenuItem icon={Eye} label="View Profile" />
                      <SoonMenuItem icon={Mail} label="Send Email" />
                      <SoonMenuItem icon={Phone} label="Schedule Call" />
                      {id !== "offer" && (
                        <DropdownMenuItem onClick={() => onMoveCandidate(candidate.id, getNextStage(id))}>
                          Move to {getNextStageTitle(id)}
                        </DropdownMenuItem>
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-xs text-muted-foreground">{candidate.email}</p>
                {candidate.phone && <p className="text-xs text-muted-foreground">{candidate.phone}</p>}
                {candidate.notes && <p className="text-xs text-muted-foreground italic">{candidate.notes}</p>}
                {candidate.lastContact && (
                  <p className="text-xs text-muted-foreground">Last contact: {candidate.lastContact}</p>
                )}
              </div>
            </CardContent>
          </Card>
        ))}

        {candidates.length === 0 && (
          <EmptyState
            compact
            icon={Users}
            title="No candidates"
            action={
              <Button size="sm" variant="outline" className="mt-2" onClick={() => onAddCandidate(id)}>
                <Plus />
                Add First
              </Button>
            }
          />
        )}
      </CardContent>
    </Card>
  );
}

function getNextStage(currentStage: string): string {
  const stages = ["sourced", "screening", "submitted", "interview", "offer"];
  const currentIndex = stages.indexOf(currentStage);
  return stages[currentIndex + 1] || currentStage;
}

function getNextStageTitle(currentStage: string): string {
  const titles: Record<string, string> = {
    sourced: "Screening",
    screening: "Client Submitted",
    submitted: "Interview",
    interview: "Offer",
  };
  return titles[currentStage] || "";
}
