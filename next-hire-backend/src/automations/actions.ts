import { Op, type Transaction } from "sequelize";
import {
  Automation,
  AutomationConnection,
  AutomationRun,
  AutomationStep,
  AutomationTemplate,
  Notification,
  Task,
} from "../models";
import { findInterview, invitationOf } from "../services/interviewEmails";
import { emailCandidate, emailsPerDay, STOP_TEXT, withStopLink } from "../services/candidateEmails";
import { canSendEmail, deliverEmail, type EmailOptions, type EmailProblem } from "../utils/email";
import { valueAt } from "../utils/putAt";
import { mayDo } from "./access";
import { answersInWords, askAgent, mayRun, plainAnswer, readFor, withDetails } from "./agents";
import { MODULES, type ModuleKey } from "./catalogue";
import { findChangeable } from "./changeable";
import { noteResult, noteTest } from "./connectionHealth";
import { findOperation, prepareCall, sendCall, sendEvent, shownAddress } from "./calls";
import { headersFor } from "./connectionTest";
import { withoutPrivate } from "./context";
import { layOutEmail } from "./documents/email";
import type { StopLink } from "./documents/html";
import { fileName, toPdf } from "./documents/pdf";
import { toPlainText } from "./documents/text";
import { findRecruiter, findTeamMember, type KnownPerson } from "./people";
import type { SendResult } from "./sendWebhook";
import { stopUrl, wantsNoEmails } from "./stopEmails";
import { fillMapping, fillTemplate, findTemplate } from "./templates";
import { createFiller, dayFromNow, endOfNight } from "./texts";
import {
  awaitsAnswer,
  connectionIdOf,
  type Action,
  type ActionRequest,
  type AgentAction,
  type AgentContent,
  type CallAction,
  type ChangeAction,
  type DocumentAction,
  type EmailAction,
  type FilledPlace,
  type KeptDetail,
  type MappingContent,
  type NoticeAction,
  type Person,
  type ProblemCode,
  type TaskAction,
  TIME_UNITS,
  type TemplateContent,
  type WebhookAction,
} from "./types";

/**
 * What an automation can do. An action first finds out all it needs. Then it
 * sends something, or gives back `store` with what to save in the app, which is
 * saved together with the step and so done exactly once. It can also be put off:
 * until a person says yes (`hold`), or until a better time (`until`, and why).
 */

export interface Done extends SendResult {
  request?: ActionRequest;
  store?: (transaction: Transaction) => Promise<unknown>;
  /** What the actions after it can use from the receiver's answer. */
  answer?: Record<string, unknown>;
}

export interface PutOff {
  hold?: Extract<ProblemCode, "to_approve" | "details_missing">;
  until?: Date;
  why?: Extract<ProblemCode, "night" | "paused">;
  request?: ActionRequest;
}

export interface Work {
  step: AutomationStep;
  run: AutomationRun;
  automation: Automation;
  module: ModuleKey;
  /** Only finds out what would be done. Everything that could be sent is held back. */
  isRehearsal?: boolean;
}

type MessageRequest = Extract<ActionRequest, { title: string }>;

export const notDone = (code: ProblemCode, detail?: string): Done => ({
  attempt: { at: new Date().toISOString(), ms: 0, problem: { code, detail } },
});

const done = (rest: Omit<Done, "attempt">): Done => ({ attempt: { at: new Date().toISOString(), ms: 0 }, ...rest });

const DAY = 24 * 60 * 60_000;

/** The AI is shared and paid for by everyone, so one account can't use it all. */
const answersPerDay = () => Number(process.env.AUTOMATION_AI_PER_DAY) || 200;

const inShort = (text: string, length: number) => (text.length > length ? `${text.slice(0, length - 1)}…` : text);

const timeZoneOf = (automation: Automation) => automation.time_zone ?? undefined;

/** Whether the owner still has to say yes. A test asks nobody, because it only goes to them. */
const needsYes = ({ step, run, isRehearsal }: Work) =>
  isRehearsal || (!!step.action.approve && !step.approved_at && !run.is_test);

/** Who this is for. A test only ever goes to the person who does the testing. */
const findPerson = async (
  to: Person,
  { run, automation }: Pick<Work, "run" | "automation">,
): Promise<KnownPerson | undefined> => {
  if (run.is_test || to === "me") return findTeamMember(automation.created_by);
  if (to !== "recruiter") return findTeamMember(to);
  const jobId = run.context.job?.id;
  return jobId ? findRecruiter(String(jobId)) : undefined;
};

const candidateOf = ({ context: { candidate } }: AutomationRun): Pick<KnownPerson, "name" | "email"> => ({
  email: String(candidate?.email ?? ""),
  name: [candidate?.first_name, candidate?.last_name].filter(Boolean).join(" ") || "the candidate",
});

/** The template an action fills, if it has one. */
const templateIdOf = (action: Action) => {
  if (action.kind === "webhook") return action.mapping_id;
  if (action.kind === "agent") return action.agent_id;
  return action.kind === "email" || action.kind === "document" ? action.template_id : undefined;
};

/** The connection of an action. There is none in a copy of a colleague's automation, until its new owner chooses one. */
const connectionFor = async (action: Action, { created_by }: Automation) => {
  const id = connectionIdOf(action);
  return id ? AutomationConnection.findOne({ where: { id, created_by } }) : null;
};

/** Who or what an action goes to, and the template it fills, by name. For the lists of outputs. */
export const namesOf = async (action: Action, work: Pick<Work, "run" | "automation">) => {
  const nameOf = async (model: typeof AutomationConnection | typeof AutomationTemplate, id?: string) =>
    (id && (await (model as typeof AutomationTemplate).findByPk(id, { attributes: ["name"] }))?.name) || null;
  const receiver = async () => {
    if (action.kind === "document" || action.kind === "change" || action.kind === "agent") return null;
    if (action.kind === "webhook" || action.kind === "call") {
      return nameOf(AutomationConnection, action.connection_id);
    }
    if (action.to === "candidate" && !work.run.is_test) return candidateOf(work.run).name;
    return (await findPerson(action.to, work))?.name ?? null;
  };
  const operation = async () => {
    const connection = action.kind === "call" && (await connectionFor(action, work.automation));
    return (connection && action.kind === "call" && findOperation(connection, action.operation)?.name) || null;
  };
  return {
    receiver: await receiver(),
    template: action.kind === "call" ? await operation() : await nameOf(AutomationTemplate, templateIdOf(action)),
  };
};

/** The parts of its answer that an action keeps for those after it. */
export const keptBy = (action: Action): KeptDetail[] =>
  awaitsAnswer(action) && "keep" in action ? (action.keep ?? []) : [];

/** "Answer: Employee number" for a kept part of an answer. Other places already have a name. */
const placeName = (name: string, { actions }: Automation) => {
  const kept = actions.flatMap(keptBy).find(({ key }) => name === `answer.${key}`);
  return kept ? `Answer: ${kept.label}` : name;
};

const textsOf = (action: { title?: string; text?: string }, work: Work) => {
  const { run, automation, module } = work;
  const { fill, places } = createFiller(module, run.context, timeZoneOf(automation));
  return {
    // A text made only of details that are empty would leave nothing to show.
    title: fill(action.title ?? "") || automation.name,
    text: action.text ? fill(action.text) : undefined,
    places: places().map(({ name, value }) => ({ name: placeName(name, automation), value })),
  };
};

const fillFor = async (template: AutomationTemplate, { run, automation, module }: Work) =>
  fillTemplate(
    { title: template.title, content: template.content as TemplateContent },
    { module, recordId: run.record_id, context: run.context, timeZone: timeZoneOf(automation) },
  );

/** Stands for all of an answer, instead of the place of one detail. */
const WHOLE = "*";
const LONGEST_WHOLE = 20_000;

/** As data when it is JSON, otherwise as text. Of a very long one only the start. */
const wholeAnswer = (answer = "", parsed: unknown) =>
  parsed !== undefined && answer.length <= LONGEST_WHOLE
    ? parsed
    : answer.slice(0, LONGEST_WHOLE).split("\u0000").join("") || null;

/** Reads "data.employees.0.id" from a receiver's answer, or all of it. */
const readAnswer = (answer: string | undefined, keep: KeptDetail[]) => {
  let parsed: unknown;
  try {
    // The database can't store an empty character.
    parsed = JSON.parse(answer ?? "", (_key, value) =>
      typeof value === "string" ? value.split("\u0000").join("") : value,
    );
  } catch {
    parsed = undefined;
  }
  return Object.fromEntries(
    keep.map(({ key, path }) => [key, path === WHOLE ? wholeAnswer(answer, parsed) : (valueAt(parsed, path) ?? null)]),
  );
};

/** Then what should be sent waits. Someone who tries it wants to see how it goes. */
const isPaused = ({ paused_at }: AutomationConnection, { run, isRehearsal }: Work) =>
  !!paused_at && !run.is_test && !isRehearsal;

const callWebhook = async (action: WebhookAction, work: Work): Promise<Done | PutOff> => {
  const { step, run, automation, module } = work;
  const owner = automation.created_by;
  const connection = await connectionFor(action, automation);
  if (!connection) return notDone("no_connection");
  if (isPaused(connection, work)) return { until: new Date(Date.now() + DAY), why: "paused" };

  const prepare = async (): Promise<{ body: string; places?: FilledPlace[] } | undefined> => {
    if (step.request && "body" in step.request) return step.request;
    if (action.mapping_id) {
      const mapping = await findTemplate(action.mapping_id, owner, "mapping");
      if (!mapping) return undefined;
      const { data, places } = fillMapping(
        mapping.content as MappingContent,
        createFiller(module, run.context, timeZoneOf(automation)),
      );
      return { body: JSON.stringify(data), places };
    }
    return {
      body: JSON.stringify({
        type: run.event_type,
        timestamp: run.event?.created_at ?? run.created_at,
        ...(run.is_test && { live: false }),
        data: withoutPrivate(module, run.context, action.include),
      }),
    };
  };
  const prepared = await prepare();
  if (!prepared) return notDone("no_template");
  const { body, places } = prepared;
  const request = { url: shownAddress(connection), body, places };
  if (needsYes(work)) return { hold: "to_approve", request };
  // Kept before it is sent: if the server stops now, the next attempt sends the same.
  await step.update({ request });

  const { fullAnswer, ...result } = await sendEvent(
    connection,
    body,
    headersFor(connection, step.id, body, run.is_test),
    {
      needsAnswer: !!action.keep?.length,
    },
  );
  await (run.is_test ? noteTest(connection, result.attempt) : noteResult(connection, result.attempt.problem));
  return {
    ...result,
    request,
    ...(!result.attempt.problem && action.keep && { answer: readAnswer(fullAnswer, action.keep) }),
  };
};

/** Does something in a connected system. What it can do there is described in calls.ts. */
const callSystem = async (action: CallAction, work: Work): Promise<Done | PutOff> => {
  const { step, run, automation, module } = work;
  const connection = await connectionFor(action, automation);
  if (!connection) return notDone("no_connection");
  const operation = findOperation(connection, action.operation);
  if (!operation) return notDone("no_operation");
  if (isPaused(connection, work)) return { until: new Date(Date.now() + DAY), why: "paused" };

  const filler = createFiller(module, run.context, timeZoneOf(automation));
  const call = prepareCall(connection, operation, action.values, filler);
  if ("problem" in call) return notDone(call.problem.code, call.problem.detail);
  // What was said yes to, or tried before, is what goes out.
  const known = step.request && "body" in step.request ? step.request : call;
  const { method, url } = call;
  const { body, places } = known;
  const request = { method, url: shownAddress(connection, url), body, places };
  if (needsYes(work)) return { hold: "to_approve", request };
  await step.update({ request });

  const { fullAnswer, cause, ...result } = await sendCall(
    connection,
    { ...call, body },
    { id: step.id, needsAnswer: !!action.keep?.length },
  );
  await (run.is_test ? noteTest(connection, result.attempt) : noteResult(connection, cause));
  return {
    ...result,
    request,
    ...(!result.attempt.problem && action.keep && { answer: readAnswer(fullAnswer, action.keep) }),
  };
};

/** In how many days a task is due. One that was told to wait first is due after the wait. */
const daysUntilDue = ({ due_in_days, wait }: TaskAction): number | undefined =>
  wait ? (due_in_days ?? 0) + Math.floor((wait.amount * TIME_UNITS[wait.unit]) / TIME_UNITS.days) : due_in_days;

const createTask = async (action: TaskAction, work: Work): Promise<Done | PutOff> => {
  const person = await findPerson(action.to, work);
  if (!person) return notDone("no_person");
  const { run, automation } = work;
  const { title, text, places } = textsOf(action, work);
  const { job, submission, client } = run.context;
  const days = daysUntilDue(action);
  const request = { to: person.name, title, text, places };
  if (needsYes(work)) return { hold: "to_approve", request };
  return done({
    request,
    store: (transaction) =>
      Task.create(
        {
          title: inShort(title, 200),
          description: text,
          assigned_to: person.id,
          created_by: automation.created_by,
          priority: action.priority,
          status: "not_started",
          due_date: days === undefined ? undefined : dayFromNow(days, timeZoneOf(automation)),
          job_id: job?.id as string | undefined,
          submission_id: submission?.id as string | undefined,
          business_partner_id: client?.id as string | undefined,
        },
        { transaction },
      ),
  });
};

const notify = async (action: NoticeAction, work: Work): Promise<Done | PutOff> => {
  const person = await findPerson(action.to, work);
  if (!person) return notDone("no_person");
  const { title, places } = textsOf(action, work);
  const request = { to: person.name, title, places };
  if (needsYes(work)) return { hold: "to_approve", request };
  return done({
    request,
    store: (transaction) =>
      Notification.create(
        { user_id: person.id, title: inShort(title, 500), module: work.module, record_id: work.run.record_id },
        { transaction },
      ),
  });
};

/** Makes a document from a template. It stays with the run, to read, print or download. */
const makeDocument = async (action: DocumentAction, work: Work): Promise<Done> => {
  const template = await findTemplate(action.template_id, work.automation.created_by, "document");
  if (!template) return notDone("no_template");
  const { document, places } = await fillFor(template, work);
  return done({ request: { title: document.title, document, places } });
};

const changeRecord = async ({ field: path, value }: ChangeAction, work: Work): Promise<Done | PutOff> => {
  const { run, automation } = work;
  const owner = automation.created_by;
  const changeable = findChangeable(path);
  const [module, name] = path.split(".") as [ModuleKey, string];
  const id = String(run.context[module]?.id ?? "");
  const record = changeable && id ? await MODULES[module].model.findByPk(id) : null;
  if (!changeable || !record) return notDone("no_record");
  if (!(await mayDo(owner, changeable.rule, id))) return notDone("no_access");
  const from = String(record.get(name) ?? "");
  const request = { change: { field: path, from, to: value } };
  if (from === value) return { ...notDone("already_so"), request };
  if (changeable.isOpen && !changeable.isOpen(from)) return { ...notDone("not_possible"), request };
  if (needsYes(work)) return { hold: "to_approve", request };
  const store = (transaction: Transaction) =>
    changeable.save?.(record, value, owner, transaction) ??
    record.update(changeable.valuesOf?.(value) ?? { [name]: value }, { transaction });
  // A test shows what would change, and leaves the record as it is.
  return done({ request, ...(!run.is_test && { store }) });
};

/** How many actions of this kind this person's automations did in the last 24 hours. */
const doneToday = (owner: string, kind: Action["kind"]) =>
  AutomationStep.count({
    where: { kind, status: "done", finished_at: { [Op.gt]: new Date(Date.now() - DAY) } },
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

/** What the email will say. Once a person said yes to it, or it was tried before, it stays the same. */
const prepareEmail = async (
  action: EmailAction,
  receiver: { to: string; to_email: string },
  work: Work,
): Promise<MessageRequest | undefined> => {
  const { step, automation } = work;
  if (step.request && "title" in step.request) return { ...step.request, ...receiver };

  const owner = automation.created_by;
  const template = action.template_id ? await findTemplate(action.template_id, owner, "email") : undefined;
  const attached = action.attachment_id ? await findTemplate(action.attachment_id, owner, "document") : undefined;
  if (template === null || attached === null) return undefined;

  const filled = template && (await fillFor(template, work));
  const attachment = attached && (await fillFor(attached, work));
  const own = textsOf(action, work);
  const places = [...(filled?.places ?? own.places), ...(attachment?.places ?? [])];
  return {
    ...receiver,
    title: filled ? filled.document.title || automation.name : own.title,
    text: filled ? toPlainText(filled.document.blocks) : (own.text ?? ""),
    ...(filled && { document: filled.document }),
    ...(attachment && { attachment: attachment.document }),
    // A detail used in the email as well as the document counts once.
    places: [...new Map(places.map((place) => [place.name, place])).values()],
  };
};

/** What a candidate reads about an interview also goes into their calendar. */
const invitationFor = async ({ module, run, automation }: Work) => {
  const interview = module === "interview" ? await findInterview(run.record_id) : null;
  return interview ? invitationOf(interview, { timeZone: timeZoneOf(automation) }) : undefined;
};

const EMAIL_PROBLEMS: Record<EmailProblem, ProblemCode> = {
  failed: "email_failed",
  unverified: "email_unverified",
};

const email = async (action: EmailAction, work: Work): Promise<Done | PutOff> => {
  const { step, run, automation } = work;
  if (!canSendEmail() && !work.isRehearsal) return notDone("email_off");
  const isToCandidate = action.to === "candidate" && !run.is_test;
  const candidateId = String(run.context.candidate?.id ?? "");
  const person = isToCandidate ? candidateOf(run) : await findPerson(action.to, work);
  if (!person?.email) return notDone("no_person");
  if (isToCandidate && (await wantsNoEmails(candidateId))) return notDone("opted_out");

  const request = await prepareEmail(action, { to: person.name, to_email: person.email }, work);
  if (!request) return notDone("no_template");
  if (needsYes(work)) return { hold: "to_approve", request };
  // "Dear ," is worse than a late email, so a person looks at it first.
  const isIncomplete = request.places?.some(({ value }) => value === null);
  if (isToCandidate && isIncomplete && !step.approved_at) return { hold: "details_missing", request };
  const morning = isToCandidate && !action.at_night && !step.approved_at && endOfNight(timeZoneOf(automation));
  if (morning) return { until: morning, why: "night", request };
  if ((await doneToday(automation.created_by, "email")) >= emailsPerDay()) return notDone("email_limit");

  const stop: StopLink | undefined = isToCandidate ? { text: STOP_TEXT, url: stopUrl(candidateId) } : undefined;
  const { title, text = "", document, attachment } = request;
  // A text written in the automation itself gets the same look as a template.
  const page = document ?? { title, blocks: [{ type: "text" as const, text }] };
  const { html, pictures } = await layOutEmail(page, { stop });
  const start = Date.now();
  const message: EmailOptions = {
    to: person.email,
    subject: title.replace(/\s+/g, " "),
    text: stop ? withStopLink(text, stop) : text,
    html,
    replyTo: (await findTeamMember(automation.created_by))?.email,
    stopUrl: stop?.url,
    invitation: action.to === "candidate" ? await invitationFor(work) : undefined,
    attachments: [
      ...pictures,
      ...(attachment
        ? [
            {
              filename: fileName(attachment.title, "pdf"),
              content: await toPdf(attachment),
              contentType: "application/pdf",
            },
          ]
        : []),
    ],
  };
  const problem = isToCandidate
    ? await emailCandidate(message, {
        ownerId: automation.created_by,
        candidateId,
        submissionId: run.context.submission?.id as string | undefined,
        name: person.name,
        source: "event",
        text,
      })
    : await deliverEmail(message);
  const attempt = { at: new Date(start).toISOString(), ms: Date.now() - start };
  return { attempt: problem ? { ...attempt, problem: { code: EMAIL_PROBLEMS[problem] } } : attempt, request };
};

/** Lets an AI agent read the record. What it says is kept, and is there for the actions after it. */
const startAgent = async (action: AgentAction, work: Work): Promise<Done | PutOff> => {
  const { step, run, automation, module } = work;
  const owner = automation.created_by;
  // Empty in a ready-made automation, until someone chooses one.
  const agent = action.agent_id ? await findTemplate(action.agent_id, owner, "agent") : null;
  if (!agent) return notDone("no_template");
  const content = withDetails(agent.content as AgentContent, module, run.context);
  const known = step.request && "agent" in step.request ? step.request.agent : undefined;
  if (!(await mayRun(content, owner, run.context))) return notDone("no_permission");
  const before = automation.actions.slice(0, step.position).flatMap(keptBy);
  const data = known?.data ?? (await readFor(content, module, run.context, before));
  const request = { agent: { instructions: content.instructions, data } };
  if (needsYes(work)) return { hold: "to_approve", request };
  if ((await doneToday(owner, "agent")) >= answersPerDay()) return { ...notDone("ai_limit"), request };
  const start = Date.now();
  const reply = await askAgent(owner, content, data);
  const attempt = { at: new Date(start).toISOString(), ms: Date.now() - start, ai: reply.ai };
  if ("problem" in reply) return { attempt: { ...attempt, problem: { code: reply.problem } }, request };
  const answers = answersInWords(content.answers, reply.values);
  const answer = Object.fromEntries(action.keep.map(({ key, path }) => [key, plainAnswer(reply.values[path])]));
  return { attempt, request: { agent: { ...request.agent, answers, ...(reply.web && { web: reply.web }) } }, answer };
};

/** Does one action, finds out what to store for it, or puts it off. */
export const perform = (work: Work): Promise<Done | PutOff> => {
  const { action } = work.step;
  switch (action.kind) {
    case "webhook":
      return callWebhook(action, work);
    case "call":
      return callSystem(action, work);
    case "task":
      return createTask(action, work);
    case "notice":
      return notify(action, work);
    case "document":
      return makeDocument(action, work);
    case "email":
      return email(action, work);
    case "change":
      return changeRecord(action, work);
    case "agent":
      return startAgent(action, work);
  }
};

/** Emailing a candidate takes a job they applied to. Being in the database isn't enough. */
export const canEmailCandidate = (module: ModuleKey): boolean =>
  module !== "candidate" && Object.keys(MODULES[module].parents).length > 0;
