import { useState } from "react";
import { ArrowRight, Eye } from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { isAllowed } from "@/lib/access";
import {
  automationUrls,
  capitalize,
  choiceLabel,
  fieldLabel,
  hostOf,
  integrationUrls,
  waitText,
  inSentence,
} from "@/lib/automations";
import { formatDateTime } from "@/lib/format";
import { humanize } from "@/lib/status";
import type {
  Action,
  AutomationInput,
  AutomationRunDetail,
  Catalogue,
  Output,
  PagePart,
  RunStep,
} from "@/services/automationService";
import { AgentAnswers } from "./AgentAnswers";
import { Attempts, prettyJson } from "./Attempts";
import { CodeBox } from "./CodeBox";
import { Decision } from "./Decision";
import { FilledPlaces, SentValues } from "./FilledPlaces";
import { More } from "./More";
import { OutputPage } from "./OutputPage";
import { PageDialog } from "./PageDialog";
import { PagePreview } from "./PagePreview";
import { receiverOf } from "./receiver";
import { Station } from "./Station";

const SENDS: Partial<Record<RunStep["status"], string>> = {
  to_approve: "What will be sent",
  planned: "What would be sent",
};

/** Every attempt and exactly what was sent, for whoever runs the receiving system. */
const TechnicalDetails = ({ step }: { step: RunStep }) => (
  <More title="Technical Details">
    <Attempts attempts={step.attempts} />
    {step.request && "url" in step.request && (
      <CodeBox
        label={`${SENDS[step.status] ?? "What Was Sent"} to ${step.request.method ? `${step.request.method} ${step.request.url}` : hostOf(step.request.url)}`}
      >
        {prettyJson(step.request.body)}
      </CodeBox>
    )}
  </More>
);

/** Problems that are solved by changing the connection. */
export const CONNECTION_PROBLEMS = [
  "paused",
  "refused_key",
  "not_found",
  "unknown_address",
  "unsafe_address",
  "moved",
  "gone",
  "sign_in_failed",
  "not_allowed",
];

/** How a step is called in each state. A test leaves records as they are. */
export const stepTitle = ({ status, action, receiver: name, template }: Output, isTest: boolean): string => {
  const person = name ?? "a person";
  const receiver = name ?? "a deleted connection";
  const page = template ?? "The document";
  const agent = template ?? "The AI agent";
  const did = template ?? "Something";
  const changed = action.kind === "change" ? humanize(action.field.split(".")[1]) : "";
  const titles: Record<Action["kind"], Record<RunStep["status"], string>> = {
    webhook: {
      done: `Webhook sent to ${receiver}`,
      failed: `Webhook to ${receiver} failed`,
      retrying: `Sending to ${receiver} again soon`,
      waiting: `Webhook to ${receiver}`,
      planned: `It would send a webhook to ${receiver}`,
      to_approve: `Webhook to ${receiver} is ready`,
      skipped: `Webhook to ${receiver} not sent`,
    },
    call: {
      done: `${did} in ${receiver}: done`,
      failed: `${did} in ${receiver} failed`,
      retrying: `Trying it in ${receiver} again soon`,
      waiting: `${did} in ${receiver}`,
      planned: `It would do this in ${receiver}: ${did}`,
      to_approve: `${did} in ${receiver} is ready`,
      skipped: `${did} in ${receiver}: not done`,
    },
    email: {
      done: `Email sent to ${person}`,
      failed: "Email not sent",
      retrying: "Sending the email again soon",
      waiting: name ? `Email to ${name}` : "Email",
      planned: `It would send an email to ${person}`,
      to_approve: `Email to ${person} is ready`,
      skipped: "Email not sent",
    },
    task: {
      done: `Task created for ${person}`,
      failed: "Task not created",
      retrying: "Creating the task again soon",
      waiting: name ? `Task for ${name}` : "Task",
      planned: `It would create a task for ${person}`,
      to_approve: `Task for ${person} is ready`,
      skipped: "Task not created",
    },
    notice: {
      done: `${person} was notified`,
      failed: "Nobody was notified",
      retrying: "Notifying again soon",
      waiting: name ? `Message to ${name}` : "Message",
      planned: `It would notify ${person}`,
      to_approve: `Message to ${person} is ready`,
      skipped: "Nobody was notified",
    },
    document: {
      done: `${page} was created`,
      failed: "Document not created",
      retrying: "Creating the document again soon",
      waiting: template ?? "Document",
      planned: template ? `It would create "${template}"` : "It would create a document",
      to_approve: `${page} is ready`,
      skipped: "Document not created",
    },
    agent: {
      done: `${agent} answered`,
      failed: `${agent} gave no answer`,
      retrying: `Asking ${agent} again soon`,
      waiting: agent,
      planned: `It would ask ${template ? `"${template}"` : "an AI agent"}`,
      to_approve: `${agent} is ready to start`,
      skipped: `${agent} was not asked`,
    },
    change: {
      done: `${changed} changed`,
      failed: `${changed} not changed`,
      retrying: `Changing the ${inSentence(changed)} again soon`,
      waiting: `Change of the ${inSentence(changed)}`,
      planned: `It would change the ${inSentence(changed)}`,
      to_approve: `Change of the ${inSentence(changed)} is ready`,
      skipped: `${changed} not changed`,
    },
  };
  return titles[action.kind][isTest && action.kind === "change" && status === "done" ? "planned" : status];
};

export interface PathProps {
  /** One that happened, or one that was only worked out. */
  run: Pick<
    AutomationRunDetail,
    "event_type" | "event_label" | "record_label" | "is_test" | "status" | "created_at" | "context" | "checks" | "steps"
  > &
    Partial<Pick<AutomationRunDetail, "may" | "event">> & { automation?: { match?: AutomationInput["match"] } };
  catalogue: Catalogue;
  /** After the person said yes or no. Left out where they can't. */
  onDecided?: () => void;
}

/** "Submission: Status: Pipeline → First Round" */
export const ChangedValue = ({
  field,
  from,
  to,
  catalogue,
}: {
  field: string;
  from: string;
  to: string;
  catalogue: Catalogue;
}) => (
  <p className="flex flex-wrap items-center gap-2 rounded-md border bg-surface p-3 text-sm">
    <span className="font-medium text-foreground">{fieldLabel(catalogue, field)}</span>
    <span className="text-muted-foreground">{from ? choiceLabel(field, from) : "Empty"}</span>
    <ArrowRight className="size-4 text-muted-foreground" aria-label="becomes" />
    <span className="text-foreground">{choiceLabel(field, to)}</span>
  </p>
);

/** What a message says, with its finished pages to open. */
const SentMessage = ({ step, catalogue }: { step: RunStep; catalogue: Catalogue }) => {
  const [open, setOpen] = useState<PagePart>();
  if (step.request && "change" in step.request) return <ChangedValue {...step.request.change} catalogue={catalogue} />;
  if (step.request && "agent" in step.request) return <AgentAnswers {...step.request.agent} />;
  if (step.request && "body" in step.request && step.request.method) {
    return (
      <div className="space-y-2 rounded-md border bg-surface p-3">
        <SentValues places={step.request.places} />
      </div>
    );
  }
  if (!step.request || !("title" in step.request)) return null;
  const { request, pages } = step;
  const page = open && request[open];
  const html = open && pages?.[open];
  return (
    <div className="space-y-2 rounded-md border bg-surface p-3 text-sm [overflow-wrap:anywhere]">
      {receiverOf(request) && <p className="text-xs text-muted-foreground">To {receiverOf(request)}</p>}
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
                    ? "View Email"
                    : "View Document"}
              </Button>
            ),
        )}
      </div>
      {open && page && (
        <PageDialog
          title={page.title}
          description={
            html
              ? "This is how it would look. Nothing was sent."
              : page.paper
                ? "Choose the paper, then print or download it."
                : "This is what the person receives."
          }
          onClose={() => setOpen(undefined)}
        >
          {html ? (
            <PagePreview html={html} title={page.title} className="h-[60vh]" />
          ) : (
            <OutputPage outputId={step.id} part={open} title={page.title} paper={page.paper} catalogue={catalogue} />
          )}
        </PageDialog>
      )}
    </div>
  );
};

/** What would hold an action back when its time comes. */
const HOLDS: Record<NonNullable<RunStep["waits_for"]>, string> = {
  to_approve: "It would first wait for your yes.",
  details_missing: "Some details are missing, so it would first ask you.",
  night: "It is night now, so it would wait until the morning.",
};

/** One action of a run: how it went, what it sent, and what is left to do. */
export const StepStation = ({ step, ...path }: PathProps & { step: RunStep }) => {
  const { run, catalogue, onDecided } = path;
  const { status, problem, request, action, next_attempt_at, waits_for } = step;
  const tries = step.attempts.length;
  const places = request?.places ?? [];
  const missing = places.filter(({ value }) => value === null).length;
  return (
    <Station state={status} title={stepTitle(step, run.is_test)} at={step.finished_at}>
      {problem && status !== "done" && (
        <div className="space-y-1 text-sm">
          <p className="text-foreground">{problem.title}.</p>
          <p className="text-muted-foreground">{problem.advice}</p>
          {CONNECTION_PROBLEMS.includes(problem.code) && (
            <Link to={integrationUrls.list} className="text-blue-700 hover:underline">
              Open integrations
            </Link>
          )}
        </div>
      )}
      <SentMessage step={step} catalogue={catalogue} />
      {places.length > 0 && (
        <More title={missing ? `Details Used (${missing} Missing)` : "Details Used"}>
          <FilledPlaces places={places} />
        </More>
      )}
      {status === "planned" && (action.wait || waits_for) && (
        <p className="text-sm text-muted-foreground">
          {action.wait && `${capitalize(waitText(action.wait))} after the trigger. `}
          {waits_for && HOLDS[waits_for]}
        </p>
      )}
      {status === "waiting" && (action.wait || problem) && problem?.code !== "paused" && next_attempt_at && (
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
      {(action.kind === "webhook" || action.kind === "call") && (tries > 0 || request) && (
        <TechnicalDetails step={step} />
      )}
      {step.number && (
        <Link to={automationUrls.output(step.id)} className="text-sm text-blue-700 hover:underline">
          Output {step.number}
        </Link>
      )}
      {status === "to_approve" && onDecided && isAllowed(run, "automation.manageRun") && (
        <Decision step={step} onDecided={onDecided} />
      )}
    </Station>
  );
};
