import type { FilledPlace } from "@/services/templateService";
import { CodeBox } from "./CodeBox";
import { More } from "./More";

interface AgentAnswersProps {
  answers?: FilledPlace[];
  /** What the agent was given to read. */
  data: string;
}

/** What an AI agent said, and what it read for that. */
export const AgentAnswers = ({ answers = [], data }: AgentAnswersProps) => (
  <div className="space-y-3">
    {answers.length > 0 && (
      <dl className="space-y-3 rounded-md border bg-surface p-3 text-sm [overflow-wrap:anywhere]">
        {answers.map(({ name, value }) => (
          <div key={name}>
            <dt className="text-xs text-muted-foreground">{name}</dt>
            <dd className={value === null ? "text-muted-foreground" : "whitespace-pre-wrap text-foreground"}>
              {value ?? "No answer"}
            </dd>
          </div>
        ))}
      </dl>
    )}
    <More title="What it reads">
      <CodeBox label="The details of the record, without what you didn't allow">{data}</CodeBox>
    </More>
  </div>
);
