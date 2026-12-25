import { useState, type ReactNode } from "react";
import { ChevronRight, Eye } from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { useAction } from "@/hooks/useAction";
import { isAllowed } from "@/lib/access";
import { automationUrls } from "@/lib/automations";
import { formatDateTime } from "@/lib/format";
import {
  automationService,
  type Action,
  type AutomationRunDetail,
  type Catalogue,
  type RunStep,
  type StepPart,
} from "@/services/automationService";
import { CodeBox } from "./CodeBox";
import { FilledPlaces } from "./FilledPlaces";
import { PageDialog } from "./PageDialog";
import { Station } from "./Station";

const prettyJson = (text: string) => {
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return text;
  }
};

/** Something that few people need, closed until they ask for it. */
const More = ({ title, children }: { title: string; children: ReactNode }) => (
  <Collapsible>
    <CollapsibleTrigger className="group/more flex items-center gap-1 text-sm text-blue-700 hover:underline">
      <ChevronRight className="size-4 transition-transform group-data-[state=open]/more:rotate-90" aria-hidden />
      {title}
    </CollapsibleTrigger>
    <CollapsibleContent className="space-y-3 pt-2">{children}</CollapsibleContent>
  </Collapsible>
);

/** Every attempt and exactly what was sent, for whoever runs the receiving system. */
const TechnicalDetails = ({ step }: { step: RunStep }) => (
  <More title="Technical details">
    {step.attempts.map(({ at, ms, status, answer, problem }) => (
      <div key={at} className="space-y-1 rounded-md border p-3 text-sm">
        <p>
          {formatDateTime(at)}: {status ? `answered with ${status}` : "no answer"} after {(ms / 1000).toFixed(1)} s
        </p>
        {problem?.detail && !status && <p className="text-xs text-muted-foreground">{problem.detail}</p>}
        {answer && <CodeBox label="The receiver's answer">{prettyJson(answer)}</CodeBox>}
      </div>
    ))}
    {step.request && "url" in step.request && (
      <CodeBox label={`${step.status === "to_approve" ? "What will be sent" : "What was sent"} to ${step.request.url}`}>
        {prettyJson(step.request.body)}
      </CodeBox>
    )}
  </More>
);

/** Problems that are solved by changing the connection. */
const CONNECTION_PROBLEMS = ["refused_key", "not_found", "unknown_address", "unsafe_address", "moved", "gone"];

/** How a step is called in each state. */
const stepTitle = ({ status, action, request, connection_name, template_name }: RunStep): string => {
  const person = (request && "title" in request && request.to) || "a person";
  const receiver = connection_name ?? "a deleted connection";
  const page = template_name ?? "The document";
  const titles: Record<Action["kind"], Record<RunStep["status"], string>> = {
    webhook: {
      done: `Webhook sent to ${receiver}`,
      failed: `Webhook to ${receiver} failed`,
      retrying: `Sending to ${receiver} again soon`,
      waiting: `Sending to ${receiver}`,
      to_approve: `Webhook to ${receiver} is ready`,
      skipped: `Webhook to ${receiver} not sent`,
    },
    email: {
      done: `Email sent to ${person}`,
      failed: "Email not sent",
      retrying: "Sending the email again soon",
      waiting: "Sending an email",
      to_approve: `Email to ${person} is ready`,
      skipped: "Email not sent",
    },
    task: {
      done: `Task created for ${person}`,
      failed: "Task not created",
      retrying: "Creating the task again soon",
      waiting: "Create a task",
      to_approve: `Task for ${person} is ready`,
      skipped: "Task not created",
    },
    notice: {
      done: `${person} was notified`,
      failed: "Nobody was notified",
      retrying: "Notifying again soon",
      waiting: "Notify a person",
      to_approve: `Message to ${person} is ready`,
      skipped: "Nobody was notified",
    },
    document: {
      done: `${page} was made`,
      failed: "Document not made",
      retrying: "Making the document again soon",
      waiting: "Make a document",
      to_approve: `${page} is ready`,
      skipped: "Document not made",
    },
  };
  return titles[action.kind][status];
};

export interface PathProps {
  run: AutomationRunDetail;
  catalogue: Catalogue;
  /** After the person said yes or no. Left out where they can't. */
  onDecided?: () => void;
}

/** What a message says, with its finished pages to open. */
const SentMessage = ({ step, run, catalogue }: PathProps & { step: RunStep }) => {
  const [open, setOpen] = useState<StepPart>();
  if (!step.request || !("title" in step.request)) return null;
  const { request } = step;
  const page = open && request[open];
  return (
    <div className="space-y-2 rounded-md border bg-surface p-3 text-sm [overflow-wrap:anywhere]">
      <p className="font-medium text-foreground">{request.title}</p>
      {request.text && !request.document && <p className="whitespace-pre-wrap text-muted-foreground">{request.text}</p>}
      <div className="flex flex-wrap gap-2">
        {(["document", "attachment"] as const).map(
          (part) =>
            request[part] && (
              <Button
                key={part}
                variant="outline"
                size="sm"
                className="h-auto min-h-8 max-w-full whitespace-normal text-left"
                onClick={() => setOpen(part)}
              >
                <Eye />
                {part === "attachment"
                  ? `Attachment: ${request.attachment?.title}`
                  : step.action.kind === "email"
                    ? "Open the email"
                    : "Open the document"}
              </Button>
            ),
        )}
      </div>
      {open && page && (
        <PageDialog
          runId={run.id}
          stepId={step.id}
          part={open}
          title={page.title}
          paper={page.paper}
          catalogue={catalogue}
          onClose={() => setOpen(undefined)}
        />
      )}
    </div>
  );
};

/** The person's yes or no to an action that was prepared. */
const Decision = ({ step, run, onDecided }: { step: RunStep; run: AutomationRunDetail; onDecided: () => void }) => {
  const { busy, run: act } = useAction();
  const decide = async (approve: boolean) => {
    const done = await act(() => automationService.decide(run.id, step.id, approve), {
      success: approve ? "Approved" : "Nothing will be done",
      failure: "Couldn't save your answer",
    });
    // Also when it failed: someone may have answered in another tab.
    onDecided();
    return done;
  };
  return (
    <div className="flex flex-wrap gap-2">
      <Button size="sm" disabled={busy} onClick={() => decide(true)}>
        {step.problem?.code === "details_missing" ? "Send it as it is" : "Approve"}
      </Button>
      <Button size="sm" variant="outline" disabled={busy} onClick={() => decide(false)}>
        Say no
      </Button>
    </div>
  );
};

/** One action of a run: how it went, what it sent, and what is left to do. */
export const StepStation = ({ step, ...path }: PathProps & { step: RunStep }) => {
  const { run, onDecided } = path;
  const { status, problem, request, action, next_attempt_at } = step;
  const tries = step.attempts.length;
  const places = request?.places ?? [];
  const missing = places.filter(({ value }) => value === null).length;
  return (
    <Station state={status} title={stepTitle(step)} at={step.finished_at}>
      {problem && status !== "done" && (
        <div className="space-y-1 text-sm">
          <p className="text-foreground">{problem.title}.</p>
          <p className="text-muted-foreground">{problem.advice}</p>
          {CONNECTION_PROBLEMS.includes(problem.code) && (
            <Link to={automationUrls.list} className="text-blue-700 hover:underline">
              Open connections
            </Link>
          )}
        </div>
      )}
      <SentMessage step={step} {...path} />
      {places.length > 0 && (
        <More title={missing ? `Details used (${missing} missing)` : "Details used"}>
          <FilledPlaces places={places} />
        </More>
      )}
      {status === "waiting" && (action.wait || problem) && next_attempt_at && (
        <p className="text-sm text-muted-foreground">Planned for {formatDateTime(next_attempt_at)}.</p>
      )}
      {status === "waiting" && !next_attempt_at && (
        <p className="text-sm text-muted-foreground">It starts when the action before it has its answer.</p>
      )}
      {status === "retrying" && next_attempt_at && (
        <p className="text-sm text-muted-foreground">
          Tried {tries} time{tries === 1 ? "" : "s"}. The next attempt is at {formatDateTime(next_attempt_at)}.
        </p>
      )}
      {status === "done" && tries > 1 && <p className="text-sm text-muted-foreground">It took {tries} attempts.</p>}
      {action.kind === "webhook" && (tries > 0 || request) && <TechnicalDetails step={step} />}
      {status === "to_approve" && onDecided && isAllowed(run, "automation.manageRun") && (
        <Decision step={step} run={run} onDecided={onDecided} />
      )}
    </Station>
  );
};
