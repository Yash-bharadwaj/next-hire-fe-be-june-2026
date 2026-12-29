import type { ReactNode } from "react";
import { AnswerList } from "@/components/automation/AgentAnswers";
import { WebPages } from "@/components/automation/WebPages";
import { Banner } from "@/components/shared/Banner";
import { RowsSkeleton } from "@/components/Skeletons";
import type { FilledPlace } from "@/services/templateService";
import type { RecordAgent } from "./useRecordAgents";

interface AgentReportBodyProps {
  report: RecordAgent;
  /** Buttons beside an answer. */
  actionsFor?: (answer: FilledPlace) => ReactNode;
}

/** What an agent said, that it is working, or why it couldn't answer. */
export const AgentReportBody = ({ report, actionsFor }: AgentReportBodyProps) => {
  const { agent, answers, web, isBusy } = report;
  const problem = report.failure ? { title: report.failure, advice: "" } : report.problem;
  return (
    <>
      {isBusy && (
        <p role="status" className="text-sm text-muted-foreground">
          {agent.name} is working. This takes up to a minute.
        </p>
      )}
      {!isBusy && problem && (
        <Banner tone="warning" title={problem.title}>
          {problem.advice && <p>{problem.advice}</p>}
        </Banner>
      )}
      {answers.length > 0 ? (
        <AnswerList answers={answers} web={web} actionsFor={actionsFor} />
      ) : (
        isBusy && <RowsSkeleton label="Waiting for the agent" />
      )}
      {answers.length > 0 && web && <WebPages web={web} />}
    </>
  );
};
