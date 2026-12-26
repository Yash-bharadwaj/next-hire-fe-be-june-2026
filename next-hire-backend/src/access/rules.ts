import type { BusinessPartner, CalendarEvent } from "../models";
import { isJobOwner, isJobStaff } from "../utils/jobPermissions";
import {
  automation,
  automationConnection,
  automationEvent,
  automationEventType,
  automationOutput,
  automationRun,
  automationTemplate,
  calendarEvent,
  candidate,
  client,
  experience,
  interview,
  job,
  on,
  placement,
  sentEmail,
  skill,
  submission,
  task,
  teamMember,
  ticket,
  type RecordRule,
  type Role,
} from "./records";

/**
 * Who may use a route:
 * - "visitor": open to all, and everyone is shown what a visitor is shown.
 * - "anyone": open to all, but a signed-in person may be shown more.
 * - a list of roles: only these, signed in with an active account.
 * - `on(record, { role: belongs })`: these roles, each only on the records that
 *   belong to them. The record named in the request is looked up and checked
 *   before the route runs.
 */
export type Audience = "visitor" | "anyone" | readonly Role[] | RecordRule;

const EVERYONE_SIGNED_IN: readonly Role[] = ["candidate", "recruiter", "vendor", "admin"];
const STAFF: readonly Role[] = ["recruiter", "admin"];
const RECRUITER: readonly Role[] = ["recruiter"];
const CANDIDATE: readonly Role[] = ["candidate"];
const VENDOR: readonly Role[] = ["vendor"];

const looksAfterClient = (record: BusinessPartner | null | undefined, me: string) =>
  !!record && [record.created_by, record.assigned_to].includes(me);
const ownsEvent = (record: CalendarEvent, me: string) => record.created_by === me;

/**
 * Every rule of the app, in one place. A route names its rule when it is
 * defined (see accessRouter), so a route without one doesn't compile.
 */
export const RULES = {
  // Accounts
  "account.enter": "visitor", // signing up, signing in and resetting a password
  "account.own": EVERYONE_SIGNED_IN,
  "location.view": "visitor",
  "calendar.read": "visitor", // the calendar of a recruiter, whose address holds its own proof
  "candidate.stopEmails": "visitor", // from the link in an email, which holds its own proof
  "automation.sendData": "visitor", // another system, whose address holds its own proof
  "automation.tick": "visitor", // the clock of AWS, which brings a key
  "dashboard.view": ["candidate", "recruiter", "vendor"],
  "file.open": EVERYONE_SIGNED_IN,

  // Jobs
  "job.browse": "anyone",
  "job.viewPublicPage": "visitor",
  "job.view": on(job, {
    recruiter: isJobStaff,
    candidate: () => true,
    vendor: () => true,
    admin: () => true,
  }),
  "job.search": RECRUITER,
  "job.create": RECRUITER,
  "job.list": RECRUITER,
  "job.manage": on(job, { recruiter: isJobStaff }),
  "job.manageTeamMember": on(teamMember, { recruiter: (member, me) => isJobStaff(member.job, me) }),
  "job.assign": on(job, { recruiter: isJobOwner }),
  "job.delete": on(job, { recruiter: isJobOwner }),
  "job.apply": CANDIDATE,
  "job.save": CANDIDATE,
  "job.browseAsCandidate": CANDIDATE,
  "job.browseAsVendor": VENDOR,
  "job.submitCandidate": VENDOR,

  // Submissions, interviews and placements. "On the job" is explained at isJobStaff.
  "submission.create": ["candidate", "vendor"],
  "submission.list": RECRUITER,
  "submission.stats": ["candidate", "recruiter", "vendor"],
  "submission.view": on(submission, {
    recruiter: (record, me) => isJobStaff(record.job, me),
    candidate: (record, me) => record.candidate?.user_id === me,
    vendor: (record, me) => record.submitted_by === me,
  }),
  "submission.manage": on(submission, { recruiter: (record, me) => isJobStaff(record.job, me) }),
  "submission.listOwn": CANDIDATE,
  "submission.withdraw": on(submission, { candidate: (record, me) => record.candidate?.user_id === me }),
  "submission.listSent": VENDOR,

  "interview.list": ["candidate", "recruiter"],
  "interview.listOwn": CANDIDATE,
  "interview.schedule": on(submission, { recruiter: (record, me) => isJobStaff(record.job, me) }),
  "interview.view": on(interview, {
    recruiter: (record, me) => record.interviewer_id === me || isJobStaff(record.submission?.job, me),
    candidate: (record, me) => record.submission?.candidate?.user_id === me,
  }),
  "interview.comment": on(interview, {
    recruiter: (record, me) => record.interviewer_id === me || isJobStaff(record.submission?.job, me),
  }),
  "interview.edit": on(interview, {
    recruiter: (record, me) => isJobStaff(record.submission?.job, me),
    candidate: (record, me) => record.submission?.candidate?.user_id === me,
  }),
  "interview.manage": on(interview, { recruiter: (record, me) => isJobStaff(record.submission?.job, me) }),

  "placement.list": ["candidate", "recruiter", "vendor"],
  "placement.view": on(placement, {
    recruiter: (record, me) => record.recruiter_id === me,
    candidate: (record, me) => record.candidate?.user_id === me,
    vendor: (record, me) => record.vendor_id === me,
  }),
  "placement.create": on(submission, { recruiter: (record, me) => isJobStaff(record.job, me) }),
  "placement.manage": on(placement, { recruiter: (record, me) => record.recruiter_id === me }),

  // People and clients
  "candidate.ownProfile": CANDIDATE,
  "candidate.view": RECRUITER,
  "candidate.add": RECRUITER,
  "candidate.edit": RECRUITER,
  "candidate.delete": on(candidate, { recruiter: (record, me) => record.created_by === me }),
  "candidate.manageOwnPool": VENDOR,
  "candidate.managePooled": on(candidate, { vendor: (record, me) => record.created_by === me }),
  "candidate.ownSkill": on(skill, { candidate: (record, me) => record.candidate?.user_id === me }),
  "candidate.ownExperience": on(experience, { candidate: (record, me) => record.candidate?.user_id === me }),
  "recruiter.ownProfile": RECRUITER,
  "recruiter.viewTeam": RECRUITER,
  "report.view": RECRUITER,
  "calendarAccount.own": RECRUITER,
  "vendor.ownProfile": VENDOR,
  "client.list": RECRUITER,
  "client.create": RECRUITER,
  "client.manage": on(client, { recruiter: looksAfterClient }),
  "client.delete": on(client, { recruiter: (record, me) => record.created_by === me }),
  "client.contacts": RECRUITER,

  // Everyday tools
  "task.list": RECRUITER,
  "task.create": RECRUITER,
  "task.manage": on(task, {
    recruiter: (record, me) =>
      [record.created_by, record.assigned_to].includes(me) ||
      isJobStaff(record.job ?? record.submission?.job, me) ||
      looksAfterClient(record.businessPartner, me),
  }),
  "calendar.own": EVERYONE_SIGNED_IN,
  "calendar.manageEvent": on(calendarEvent, {
    candidate: ownsEvent,
    recruiter: ownsEvent,
    vendor: ownsEvent,
    admin: ownsEvent,
  }),
  // A new ticket is open to every recruiter until one of them takes it on.
  "ticket.list": EVERYONE_SIGNED_IN,
  "ticket.create": EVERYONE_SIGNED_IN,
  "ticket.assign": STAFF,
  "ticket.manage": on(ticket, {
    recruiter: (record, me) => !record.assignee_id || [record.reporter_id, record.assignee_id].includes(me),
    admin: () => true,
  }),
  "ticket.delete": on(ticket, {
    recruiter: (record, me) => [record.reporter_id, record.assignee_id].includes(me),
    admin: () => true,
  }),
  "settings.payRatePrompt": RECRUITER,

  // Emails to candidates. Everyone sees those that went out in their own name.
  "email.list": RECRUITER,
  "email.send": RECRUITER,
  "email.manage": on(sentEmail, { recruiter: (record, me) => record.owner_id === me }),

  // Automations. What one may react to and send follows the rules above, for its owner.
  "automation.use": RECRUITER,
  "automation.manage": on(automation, { recruiter: (record, me) => record.created_by === me }),
  "automation.copy": on(automation, { recruiter: (record, me) => record.created_by === me || record.is_shared }),
  "automation.manageConnection": on(automationConnection, { recruiter: (record, me) => record.created_by === me }),
  "automation.manageEventType": on(automationEventType, { recruiter: (record, me) => record.created_by === me }),
  "automation.manageTemplate": on(automationTemplate, { recruiter: (record, me) => record.created_by === me }),
  "automation.manageOutput": on(automationOutput, {
    recruiter: (record, me) => record.run?.automation?.created_by === me,
  }),
  // What someone did themselves, and what reached their automations.
  "automationEvent.view": on(automationEvent, {
    recruiter: (record, me) =>
      record.actor_id === me || !!record.runs?.some(({ automation: by }) => by?.created_by === me),
  }),
  "automation.manageRun": on(automationRun, { recruiter: (record, me) => record.automation?.created_by === me }),
} as const satisfies Record<string, Audience>;

export type RuleName = keyof typeof RULES;
