import { Op, type Transaction } from "sequelize";
import { Automation, AutomationConnection, AutomationRun, AutomationStep, Notification, Task } from "../models";
import { canSendEmail, sendEmail } from "../utils/email";
import { MODULES, type ModuleKey } from "./catalogue";
import { withoutPrivate } from "./context";
import { findRecruiter, findTeamMember, type KnownPerson } from "./people";
import { decrypt, signatureHeaders } from "./secrets";
import { sendWebhook, type SendResult } from "./sendWebhook";
import { dayFromNow, fillIn } from "./texts";
import type { ActionRequest, EmailAction, NoticeAction, Person, ProblemCode, TaskAction, WebhookAction } from "./types";

/**
 * What an automation can do. An action first finds out all it needs, and then
 * either sends something, or gives back `store` with what to save in the app.
 * That is saved together with the step, so it is done exactly once.
 */

export interface Done extends SendResult {
  request?: ActionRequest;
  store?: (transaction: Transaction) => Promise<unknown>;
}

export interface Work {
  step: AutomationStep;
  run: AutomationRun;
  automation: Automation;
  module: ModuleKey;
}

export const notDone = (code: ProblemCode, detail?: string): Done => ({
  attempt: { at: new Date().toISOString(), ms: 0, problem: { code, detail } },
});

const done = (rest: Omit<Done, "attempt">): Done => ({ attempt: { at: new Date().toISOString(), ms: 0 }, ...rest });

const DAY = 24 * 60 * 60_000;

/**
 * Emails go out under the app's own name, so one account can't be used to flood
 * people. Emails sent at the same moment can go a few over it.
 */
const emailsPerDay = () => Number(process.env.AUTOMATION_EMAILS_PER_DAY) || 200;

const inShort = (text: string, length: number) => (text.length > length ? `${text.slice(0, length - 1)}…` : text);

/** Who this is for. A test only ever goes to the person who does the testing. */
const findPerson = async (to: Person, { run, automation }: Work): Promise<KnownPerson | undefined> => {
  if (run.is_test || to === "me") return findTeamMember(automation.created_by);
  if (to !== "recruiter") return findTeamMember(to);
  const jobId = run.context.job?.id;
  return jobId ? findRecruiter(String(jobId)) : undefined;
};

const textsOf = (action: { title: string; text?: string }, { run, automation, module }: Work) => {
  const fill = (text: string) => fillIn(text, module, run.context, automation.time_zone ?? undefined);
  // A text made only of details that are empty would leave nothing to show.
  const title = fill(action.title) || automation.name;
  return { title: run.is_test ? `Test: ${title}` : title, text: action.text ? fill(action.text) : undefined };
};

const callWebhook = async (action: WebhookAction, { step, run, automation, module }: Work): Promise<Done> => {
  const connection = await AutomationConnection.findOne({
    where: { id: action.connection_id, created_by: automation.created_by },
  });
  if (!connection) return notDone("no_connection");

  const sentBefore = step.request && "body" in step.request ? step.request.body : undefined;
  const body =
    sentBefore ??
    JSON.stringify({
      type: run.event_type,
      timestamp: run.event?.created_at ?? run.created_at,
      ...(run.is_test && { test: true }),
      data: withoutPrivate(module, run.context, action.include),
    });
  const request = { url: connection.url, body };
  // Kept before it is sent: if the server stops now, the next attempt sends the same.
  await step.update({ request });

  const result = await sendWebhook(connection.url, body, {
    ...(connection.auth_header_name &&
      connection.auth_header_value && {
        [connection.auth_header_name]: decrypt(connection.auth_header_value),
      }),
    ...signatureHeaders(decrypt(connection.signing_secret), step.id, body),
  });
  return { ...result, request };
};

const createTask = async (action: TaskAction, work: Work): Promise<Done> => {
  const person = await findPerson(action.to, work);
  if (!person) return notDone("no_person");
  const { run, automation } = work;
  const { title, text } = textsOf(action, work);
  const { job, submission, client } = run.context;
  return done({
    request: { to: person.name, title, text },
    store: (transaction) =>
      Task.create(
        {
          title: inShort(title, 200),
          description: text,
          assigned_to: person.id,
          created_by: automation.created_by,
          priority: action.priority,
          status: "not_started",
          due_date:
            action.due_in_days === undefined
              ? undefined
              : dayFromNow(action.due_in_days, automation.time_zone ?? undefined),
          job_id: job?.id as string | undefined,
          submission_id: submission?.id as string | undefined,
          business_partner_id: client?.id as string | undefined,
        },
        { transaction },
      ),
  });
};

const notify = async (action: NoticeAction, work: Work): Promise<Done> => {
  const person = await findPerson(action.to, work);
  if (!person) return notDone("no_person");
  const { title } = textsOf(action, work);
  return done({
    request: { to: person.name, title },
    store: (transaction) =>
      Notification.create(
        { user_id: person.id, title: inShort(title, 500), module: work.module, record_id: work.run.record_id },
        { transaction },
      ),
  });
};

const emailsToday = (owner: string) =>
  AutomationStep.count({
    where: { kind: "email", status: "done", finished_at: { [Op.gt]: new Date(Date.now() - DAY) } },
    include: [
      {
        model: AutomationRun,
        as: "run",
        required: true,
        attributes: [],
        include: [
          { model: Automation, as: "automation", required: true, attributes: [], where: { created_by: owner } },
        ],
      },
    ],
  });

const email = async (action: EmailAction, work: Work): Promise<Done> => {
  const { run, automation } = work;
  if (!canSendEmail()) return notDone("email_off");
  const { candidate } = run.context;
  const person: Pick<KnownPerson, "name" | "email"> | undefined =
    action.to === "candidate" && !run.is_test
      ? {
          email: String(candidate?.email ?? ""),
          name: [candidate?.first_name, candidate?.last_name].filter(Boolean).join(" ") || "the candidate",
        }
      : await findPerson(action.to, work);
  if (!person?.email) return notDone("no_person");
  if ((await emailsToday(automation.created_by)) >= emailsPerDay()) return notDone("email_limit");

  const { title, text = "" } = textsOf(action, work);
  const request = { to: person.name, title, text };
  const start = Date.now();
  const wasSent = await sendEmail({
    to: person.email,
    subject: title.replace(/\s+/g, " "),
    text,
    replyTo: (await findTeamMember(automation.created_by))?.email,
  });
  const attempt = { at: new Date(start).toISOString(), ms: Date.now() - start };
  return wasSent ? { attempt, request } : { attempt: { ...attempt, problem: { code: "email_failed" } }, request };
};

/** Does one action, or finds out what to store for it. */
export const perform = (work: Work): Promise<Done> => {
  const { action } = work.step;
  switch (action.kind) {
    case "webhook":
      return callWebhook(action, work);
    case "task":
      return createTask(action, work);
    case "notice":
      return notify(action, work);
    case "email":
      return email(action, work);
  }
};

/** Emailing a candidate takes a job they applied to. Being in the database isn't enough. */
export const canEmailCandidate = (module: ModuleKey): boolean =>
  module !== "candidate" && Object.keys(MODULES[module].parents).length > 0;
