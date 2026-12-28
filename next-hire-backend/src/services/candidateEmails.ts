import { Op } from "sequelize";
import type { StopLink } from "../automations/documents/html";
import { layOutEmail } from "../automations/documents/email";
import { toPlainText } from "../automations/documents/text";
import { maySee, contextFor } from "../automations/access";
import { answerFields, readFor } from "../automations/agents";
import { buildContext } from "../automations/context";
import { labelOf, MODULES, plainFields, type ModuleKey } from "../automations/catalogue";
import { findTeamMember } from "../automations/people";
import { explain } from "../automations/problems";
import { stopUrl } from "../automations/stopEmails";
import { fillTemplate, findTemplate } from "../automations/templates";
import type { FilledDocument, TemplateContent } from "../automations/types";
import { createError } from "../middleware/errorHandler";
import { Candidate, Interview, Job, Placement, SentEmail, Submission, User } from "../models";
import type { EmailSource } from "../models/SentEmail";
import { canSendEmail, deliverEmail, type EmailOptions, type EmailProblem } from "../utils/email";
import { logger } from "../utils/logger";

/** Emails to candidates: sending them, and keeping what was said. */

const DAY = 24 * 60 * 60_000;

/** The app sends under one name for everyone, so one account can't be used to flood people. */
export const emailsPerDay = () => Number(process.env.AUTOMATION_EMAILS_PER_DAY) || 200;

interface About {
  /** The recruiter in whose name it goes out. */
  ownerId: string;
  candidateId: string;
  submissionId?: string | null;
  name: string;
  source: EmailSource;
  /** What to keep, when more was added to the end of the email itself. */
  text?: string;
}

/** Sends an email to a candidate, and keeps it for the Email Center whether it went out or not. */
export const emailCandidate = async (options: EmailOptions, about: About): Promise<EmailProblem | undefined> => {
  const problem = await deliverEmail(options);
  try {
    await SentEmail.create({
      owner_id: about.ownerId,
      candidate_id: about.candidateId,
      submission_id: about.submissionId || null,
      receiver: options.to,
      receiver_name: about.name || options.to,
      subject: options.subject,
      text: about.text ?? options.text ?? "",
      source: about.source,
      problem: problem ?? null,
    });
  } catch (error) {
    // The email is out by now. That it can't be listed is no reason to say that it failed.
    logger.error("An email to a candidate could not be kept", error);
  }
  return problem;
};

export const STOP_TEXT = "You get this email because of a job application.";

/** The end of an email with which a candidate can stop them. */
export const withStopLink = (text: string, stop: StopLink) =>
  `${text}\n\n--\n${stop.text} Stop these emails: ${stop.url}`;

const findReceiver = async (candidateId: string) => {
  const candidate = await Candidate.findByPk(candidateId, {
    attributes: ["id", "first_name", "last_name", "stopped_emails_at"],
    include: [{ model: User, as: "user", attributes: ["email"] }],
  });
  if (!candidate) throw createError("Candidate not found", 404);
  return {
    id: candidate.id,
    name: [candidate.first_name, candidate.last_name].filter(Boolean).join(" "),
    email: candidate.user?.email ?? "",
    hasStopped: !!candidate.stopped_emails_at,
  };
};

const findOwnSubmissions = async (userId: string, candidateId: string) => {
  const submissions = await Submission.findAll({
    where: { candidate_id: candidateId },
    attributes: ["id"],
    include: [{ model: Job, as: "job", attributes: ["title", "company_name"] }],
    order: [["created_at", "DESC"]],
  });
  const isSeen = await Promise.all(submissions.map(({ id }) => maySee(userId, "submission", id)));
  return submissions.filter((_submission, index) => isSeen[index]);
};

/** Whom an email would go to, and the applications it can be about. */
export const readReceiver = async (userId: string, candidateId: string) => {
  const [receiver, submissions] = await Promise.all([
    findReceiver(candidateId),
    findOwnSubmissions(userId, candidateId),
  ]);
  return {
    id: receiver.id,
    name: receiver.name,
    has_email: !!receiver.email,
    has_stopped: receiver.hasStopped,
    applications: submissions.map(({ id, job }) => ({
      id,
      label: [job?.title, job?.company_name].filter(Boolean).join(" · "),
    })),
  };
};

interface Subject {
  candidateId: string;
  submissionId?: string;
}

const checkSubmission = async (userId: string, { candidateId, submissionId }: Subject) => {
  if (!submissionId) return;
  const known = await Submission.count({ where: { id: submissionId, candidate_id: candidateId } });
  if (!known || !(await maySee(userId, "submission", submissionId))) {
    throw createError("This job is not one the candidate applied to", 400);
  }
};

/** The record that fills a template: the candidate, or the newest of its kind that belongs to the application. */
const recordFor = async (module: ModuleKey, { candidateId, submissionId }: Subject) => {
  if (module === "candidate") return candidateId;
  if (!submissionId) throw createError("Choose the job this email is about, then the template", 400);
  if (module === "submission") return submissionId;
  if (module === "job") {
    return (await Submission.findByPk(submissionId, { attributes: ["job_id"] }))!.job_id;
  }
  const newest = { where: { submission_id: submissionId }, attributes: ["id"], order: [["created_at", "DESC"]] };
  const record =
    module === "interview"
      ? await Interview.findOne(newest as object)
      : module === "placement"
        ? await Placement.findOne(newest as object)
        : null;
  if (!record) throw createError(`There is no ${MODULES[module].label.toLowerCase()} for this job yet`, 409);
  return record.id;
};

/** A template with the details of this candidate, as a text to change and send. */
export const draftFor = async (userId: string, templateId: string, about: Subject, timeZone?: string) => {
  await checkSubmission(userId, about);
  const template = await findTemplate(templateId, userId, "email");
  if (!template) throw createError("This template no longer exists. Choose another one.", 404);
  const module = template.module as ModuleKey;
  const recordId = await recordFor(module, about);
  if (!(await maySee(userId, module, recordId))) throw createError("You can't use this template here", 403);
  const record = (await MODULES[module].model.findByPk(recordId))!;
  const snapshot = plainFields(module, (name) => record.get(name));
  const context = await contextFor(userId, await buildContext(module, recordId, snapshot, {}));
  const { document, places } = await fillTemplate(
    { title: template.title, content: template.content as TemplateContent },
    { module, recordId, context, timeZone },
  );
  return {
    subject: document.title,
    text: toPlainText(document.blocks),
    record: labelOf(module, context),
    missing: places.filter(({ value }) => value === null).map(({ name }) => name),
  };
};

const WRITER = `Write an email from a recruiter to the candidate in RECORD.
WISH says what the recruiter wants to say. It decides the content and the language.
Keep it short, friendly and professional. Begin with a greeting that uses the first name.
End with a polite closing and the name of the recruiter, if you know it. Leave no placeholders such as [Name].`;

/** The first version of an email, from a few words. `record` is what the AI may know, as `readFor` tells it. */
export const writeEmail = async (userId: string, sender: string | undefined, wish: string, record: string) => {
  const { values } = await answerFields(
    { userId, feature: "emails" },
    {
      instructions: `${WRITER}\n\nRECRUITER: ${sender ?? "not known"}\nWISH: ${wish}`,
      answers: [
        { key: "subject", label: "Subject", type: "text", hint: "At most 10 words" },
        { key: "text", label: "Text of the email", type: "text", hint: "With an empty line between paragraphs" },
      ],
    },
    record,
  );
  return { subject: String(values.subject ?? ""), text: String(values.text ?? "") };
};

/** Lets the AI write to a candidate. The recruiter reads it before it goes anywhere. */
export const writeWithAi = async (userId: string, about: Subject, wish: string) => {
  await checkSubmission(userId, about);
  const module = about.submissionId ? "submission" : "candidate";
  const recordId = about.submissionId ?? about.candidateId;
  const record = await MODULES[module].model.findByPk(recordId);
  if (!record) throw createError("Candidate not found", 404);
  const snapshot = plainFields(module, (name) => record.get(name));
  const context = await contextFor(userId, await buildContext(module, recordId, snapshot, {}));
  const sender = await findTeamMember(userId);
  return writeEmail(userId, sender?.name, wish, await readFor({ instructions: "", answers: [] }, module, context));
};

const writtenToday = (ownerId: string) =>
  SentEmail.count({ where: { owner_id: ownerId, created_at: { [Op.gt]: new Date(Date.now() - DAY) } } });

/** Sends what a recruiter wrote. An answer goes to the recruiter's own mailbox. */
export const sendWritten = async (
  ownerId: string,
  about: Subject,
  { subject, text }: Record<"subject" | "text", string>,
) => {
  if (!canSendEmail()) throw createError("Emails are not set up yet. Ask an administrator to do so.", 409);
  await checkSubmission(ownerId, about);
  const receiver = await findReceiver(about.candidateId);
  if (!receiver.email) throw createError(`${receiver.name} has no email address`, 409);
  if (receiver.hasStopped) throw createError(`${receiver.name} doesn't want emails from the app`, 409);
  if ((await writtenToday(ownerId)) >= emailsPerDay()) {
    throw createError("You have sent as many emails as you can in one day. Try again tomorrow.", 429);
  }
  const stop = { text: STOP_TEXT, url: stopUrl(receiver.id) };
  const page: FilledDocument = {
    title: subject,
    blocks: text.split(/\n{2,}/).map((part) => ({ type: "text", text: part })),
  };
  const { html, pictures } = await layOutEmail(page, { stop, isLetter: true });
  const problem = await emailCandidate(
    {
      to: receiver.email,
      subject,
      text: withStopLink(text, stop),
      html,
      replyTo: (await findTeamMember(ownerId))?.email,
      stopUrl: stop.url,
      attachments: pictures,
    },
    {
      ownerId,
      candidateId: receiver.id,
      submissionId: about.submissionId,
      name: receiver.name,
      source: "written",
      text,
    },
  );
  if (problem) throw createError(whyNot(problem)!.title, 502);
  return receiver.name;
};

/** Why an email didn't go out, in words. */
export const whyNot = (problem?: string | null) =>
  problem ? explain({ code: problem === "unverified" ? "email_unverified" : "email_failed" }) : null;
