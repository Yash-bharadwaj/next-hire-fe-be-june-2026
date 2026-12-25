import { Award, Bot } from "lucide-react";
import { AiPanel } from "@/components/shared/AiPanel";
import { ScoreBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getMatchLevelLabel, summarizeSkillMatrix, type SkillComparisonRow } from "@/lib/skillMatching";
import type { Submission } from "@/services/submissionService";
import { SkillMatrixTable } from "./SkillMatrixTable";

interface SubmissionMatchingTabProps {
  submission: Submission;
  skillMatrix: SkillComparisonRow[];
  scoring: boolean;
  onScore: () => void;
}

/** How well the candidate fits the job: the AI score and the skill by skill comparison. */
export const SubmissionMatchingTab = ({ submission, skillMatrix, scoring, onScore }: SubmissionMatchingTabProps) => {
  const { matchedCount, totalSkills, avgScore } = summarizeSkillMatrix(skillMatrix);
  const figures = [
    { label: "Skills Matched", value: `${matchedCount}/${totalSkills}`, className: "text-green-600" },
    { label: "Avg. Skill Score", value: `${avgScore}%`, className: "text-blue-600" },
    { label: "Skill Match Level", value: getMatchLevelLabel(avgScore), className: "text-purple-600" },
  ];
  return (
    <div className="space-y-6">
      <AiPanel
        title="Overall AI Match Score"
        description="How well the profile fits the job, scored by AI"
        action={
          submission.ai_score != null ? (
            <ScoreBadge score={submission.ai_score} />
          ) : (
            <Button onClick={onScore} loading={scoring}>
              <Bot />
              Run AI Match
            </Button>
          )
        }
      >
        <div className="grid grid-cols-3 gap-6 text-center">
          {figures.map(({ label, value, className }) => (
            <div key={label}>
              <p className={`text-xl font-semibold ${className}`}>{value}</p>
              <p className="text-sm text-muted-foreground">{label}</p>
            </div>
          ))}
        </div>
        {submission.ai_reasoning && (
          <div className="mt-4 border-t border-purple-200/60 pt-4">
            <p className="mb-1 text-xs font-medium text-purple-700">AI Reasoning</p>
            <p className="text-sm text-foreground/80">{submission.ai_reasoning}</p>
          </div>
        )}
      </AiPanel>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Award className="size-5 text-purple-600" />
            Skill Coverage
          </CardTitle>
          <CardDescription>
            Based on the candidate's recorded skills against this job's required and preferred skills.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <SkillMatrixTable rows={skillMatrix} />
        </CardContent>
      </Card>
    </div>
  );
};
