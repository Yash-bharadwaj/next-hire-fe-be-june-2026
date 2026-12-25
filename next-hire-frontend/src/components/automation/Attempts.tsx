import { formatDateTime, formatElapsed } from "@/lib/format";
import type { RunStep } from "@/services/automationService";
import { CodeBox } from "./CodeBox";

/** JSON with its lines and spaces, or the text itself when it is none. */
export const prettyJson = (text: string) => {
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return text;
  }
};

/** Every attempt to do something, and what came back. */
export const Attempts = ({ attempts }: Pick<RunStep, "attempts">) => (
  <>
    {attempts.map(({ at, ms, status, answer, problem }) => (
      <div key={at} className="space-y-1 rounded-md border p-3 text-sm">
        <p>
          {formatDateTime(at)}: {status ? `answered with ${status}` : problem ? problem.title : "done"} in{" "}
          {formatElapsed(ms)}
        </p>
        {problem?.detail && !status && <p className="text-xs text-muted-foreground">{problem.detail}</p>}
        {answer && <CodeBox label="The receiver's answer">{prettyJson(answer)}</CodeBox>}
      </div>
    ))}
  </>
);
