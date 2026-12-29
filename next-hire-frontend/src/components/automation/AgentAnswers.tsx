import type { ReactNode } from "react";
import type { FilledPlace, WebSources } from "@/services/templateService";
import { AnswerTable } from "./AnswerTable";
import { CodeBox } from "./CodeBox";
import { More } from "./More";
import { WebPages } from "./WebPages";

interface AnswerListProps {
  answers: FilledPlace[];
  web?: WebSources | null;
  /** Buttons beside an answer that says something. */
  actionsFor?: (answer: FilledPlace) => ReactNode;
}

/** What an AI agent said, each answer by its name. One alone needs no name above it. */
export const AnswerList = ({ answers, web, actionsFor }: AnswerListProps) => (
  <dl className="space-y-3 text-sm [overflow-wrap:anywhere]">
    {answers.map((answer) => {
      const { name, value, table } = answer;
      const actions = value !== null && actionsFor?.(answer);
      return (
        <div key={name} className="space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <dt className={answers.length > 1 ? "text-xs text-muted-foreground" : "sr-only"}>{name}</dt>
            {actions && <dd className="ml-auto flex items-center gap-2">{actions}</dd>}
          </div>
          <dd className={value === null ? "text-muted-foreground" : "whitespace-pre-wrap text-foreground"}>
            {table ? (
              <AnswerTable name={name} {...table} web={web} />
            ) : (
              (value ?? (web ? "Nothing found" : "No answer"))
            )}
          </dd>
        </div>
      );
    })}
  </dl>
);

interface AgentAnswersProps {
  answers?: FilledPlace[];
  /** What the agent was given to read. */
  data: string;
  /** What it read on the web. */
  web?: WebSources;
}

/** What an AI agent said, and what it read for that. */
export const AgentAnswers = ({ answers = [], data, web }: AgentAnswersProps) => (
  <div className="space-y-3">
    {answers.length > 0 && (
      <div className="rounded-md border bg-surface p-3">
        <AnswerList answers={answers} web={web} />
      </div>
    )}
    {web && <WebPages web={web} />}
    <More title="Data Used">
      <CodeBox label="Record Details">{data}</CodeBox>
    </More>
  </div>
);
