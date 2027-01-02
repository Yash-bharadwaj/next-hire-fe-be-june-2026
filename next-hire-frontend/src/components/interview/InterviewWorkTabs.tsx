import { Bot, ClipboardList, ListChecks, Sparkles } from "lucide-react";
import { Link } from "react-router-dom";
import { RecordAgentsCard } from "@/components/automation/reports/RecordAgentsCard";
import { onTab, type RecordAgents } from "@/components/automation/reports/useRecordAgents";
import { Fact } from "@/components/shared/Facts";
import { IconCard } from "@/components/shared/IconCard";
import { TextFact } from "@/components/shared/PersonFacts";
import { EditableFields, EditableRows } from "@/components/shared/RecordEdit";
import { StarRating } from "@/components/shared/StarRating";
import { EmptyState } from "@/components/shared/States";
import { ScoreBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import { useAccess } from "@/hooks/useAccess";
import { useAction } from "@/hooks/useAction";
import type { RecordEdit } from "@/hooks/useRecordEdit";
import { templateUrls } from "@/lib/automations";
import { getStatusLabel } from "@/lib/status";
import { interviewService, type Interview } from "@/services/interviewService";

interface WorkTabProps {
  interview: Interview;
  edit: RecordEdit;
  canManage: boolean;
}

const NO_AI = "The AI can't answer right now";

/** What to ask, and what the candidate said. */
export const InterviewQuestionsTab = ({ interview, edit, canManage }: WorkTabProps) => {
  const { busy, run } = useAction();
  const questions = interview.questions ?? [];

  const suggest = async () => {
    const found = await run(() => interviewService.suggestQuestions(interview.id), {
      success: ({ length }) => `${length} questions suggested. Change what you like, then save.`,
      failure: NO_AI,
    });
    if (!found) return;
    edit.start();
    edit.changeRows("questions", [
      ...edit.rowsOf("questions"),
      ...found.map((question) => ({ question, answer: "", rating: "", id: crypto.randomUUID() })),
    ]);
  };

  return (
    <IconCard
      icon={ListChecks}
      title="Interview Questions"
      description="What to ask, and what the candidate said. Only your team sees this."
      action={
        canManage && (
          <Button size="sm" variant="outline" loading={busy} onClick={() => void suggest()}>
            {!busy && <Sparkles />}
            Suggest with AI
          </Button>
        )
      }
    >
      <EditableRows edit={edit} name="questions">
        {questions.length === 0 ? (
          <EmptyState
            compact
            icon={ListChecks}
            title="No questions yet"
            description={canManage ? "Choose Edit to write them, or let the AI suggest some." : undefined}
          />
        ) : (
          <ol className="space-y-4">
            {questions.map(({ question, answer, rating }, index) => (
              <li key={index} className="space-y-1 border-l-4 border-blue-500 pl-4">
                <p className="whitespace-pre-wrap font-medium text-foreground">
                  {index + 1}. {question}
                </p>
                <p className="whitespace-pre-wrap text-muted-foreground">{answer || "No answer yet"}</p>
                {rating && <StarRating value={rating} />}
              </li>
            ))}
          </ol>
        )}
      </EditableRows>
    </IconCard>
  );
};

/** How it went: status, rating, feedback and a summary. */
export const InterviewSummaryTab = ({ interview, edit, canManage }: WorkTabProps) => {
  const { busy, run } = useAction();

  const suggest = async () => {
    const summary = await run(() => interviewService.suggestSummary(interview.id), {
      success: "Summary suggested. Change what you like, then save.",
      failure: NO_AI,
    });
    if (!summary) return;
    edit.start();
    edit.change({ summary });
  };

  return (
    <IconCard
      icon={ClipboardList}
      title="Interview Summary"
      description="How it went. Only your team sees this."
      action={
        canManage && (
          <Button size="sm" variant="outline" loading={busy} onClick={() => void suggest()}>
            {!busy && <Sparkles />}
            Summarize with AI
          </Button>
        )
      }
    >
      <EditableFields edit={edit} names={["status", "rating", "feedback", "summary"]}>
        <Fact label="Status">{getStatusLabel("interview", interview.status)}</Fact>
        <Fact label="Rating">{interview.rating && <StarRating value={interview.rating} />}</Fact>
        <TextFact label="Feedback" text={interview.feedback} />
        <TextFact label="Summary" text={interview.summary} />
        {!interview.feedback && !interview.summary && (
          <EmptyState compact icon={ClipboardList} title="No feedback or summary yet" />
        )}
      </EditableFields>
    </IconCard>
  );
};

interface InterviewAiTabProps {
  interview: Interview;
  agents: RecordAgents;
  canManage: boolean;
  scoring: boolean;
  onScore: () => void;
}

/** What the AI says: how well the candidate fits, and the answers of the person's own agents. */
export const InterviewAiTab = ({ interview, agents, canManage, scoring, onScore }: InterviewAiTabProps) => {
  const { may } = useAccess();
  const { ai_score, ai_reasoning } = interview.submission ?? {};
  return (
    <div className="space-y-6">
      <IconCard
        icon={Sparkles}
        title="AI Match"
        description="How well the candidate fits the job"
        action={
          canManage && (
            <Button size="sm" variant="outline" loading={scoring} onClick={onScore}>
              {!scoring && <Sparkles />}
              {ai_score == null ? "Score with AI" : "Score Again"}
            </Button>
          )
        }
      >
        {ai_score == null ? (
          <p className="text-muted-foreground">No score yet.</p>
        ) : (
          <div className="space-y-2">
            <ScoreBadge score={ai_score} suffix=" match" />
            {ai_reasoning && <p className="text-foreground/80">{ai_reasoning}</p>}
          </div>
        )}
      </IconCard>
      <RecordAgentsCard agents={agents} tab="ai" />
      {may("automation.use") && !agents.loading && onTab(agents, "ai", true).length === 0 && (
        <IconCard icon={Bot} title="AI Agents">
          <EmptyState
            compact
            icon={Bot}
            title="No AI agent for interviews is on yet"
            description="Create one for the module Interview. You run it here, and its answer stays on this page."
            action={
              <Button size="sm" className="mt-3" asChild>
                <Link to={templateUrls.create("agent")}>
                  <Bot />
                  Create AI Agent
                </Link>
              </Button>
            }
          />
        </IconCard>
      )}
    </div>
  );
};
