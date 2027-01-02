import type { BusinessPartner, Interview, Placement, Task, Ticket } from "../models";
import { isJobOwner, isJobStaff, knowsJob, mayHideJob } from "../utils/jobPermissions";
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
} from "./records";
import { covers, looksAfterCandidate, type Role, type Viewer } from "./viewer";

/**
 * Who may use a route:
 * - "visitor": open to all, and everyone is shown what a visitor is shown.
 * - "anyone": open to all, but a signed-in person may be shown more.
 * - a list of roles: only these, signed in with an active account.
 * What a recruiter also needs is a permission of their role in the team, see
 * permissionList.ts.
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

const looksAfterClient = (record: BusinessPartner | null | undefined, me: Viewer) =>
  !!record && covers(me, record.created_by, record.assigned_to);
/** Their own interviews, those of the people they cover, and those for their jobs. */
const followsInterview = ({ interviewer_id, submission: about }: Interview, me: Viewer) =>
  interviewer_id === me.userId ||
  isJobStaff(about?.job, me) ||
  (covers(me, interviewer_id) && !!about?.job && knowsJob(about.job, me));
const madePlacement = ({ recruiter_id, job_id }: Placement, me: Viewer) =>
  recruiter_id === me.userId || (covers(me, recruiter_id) && knowsJob({ id: job_id }, me));
const mayHandleTask = (record: Task, me: Viewer) => {
  const about = record.job ?? record.submission?.job;
  if ([record.created_by, record.assigned_to].includes(me.userId)) return true;
  if (about && !knowsJob(about, me)) return false;
  return (
    covers(me, record.created_by, record.assigned_to) ||
    isJobStaff(about, me) ||
    looksAfterClient(record.businessPartner, me)
  );
};
/** For what stays with one person, whoever they report to: their own calendar, emails and events. */
const madeIt = (record: { created_by?: string | null }, { userId }: Viewer) => record.created_by === userId;

const reportedIt = (record: Ticket, me: Viewer) => record.reporter_id === me.userId;
/** A new ticket is open to every recruiter until one of them takes it on. */
const looksAfterTicket = (record: Ticket, me: Viewer) =>
  !record.assignee_id || [record.reporter_id, record.assignee_id].includes(me.userId);

/**
 * Every rule of the app, in one place. A route names its rule when it is
 * defined (see accessRouter), so a route without one doesn't compile.
 */
export const RULES = {
  // Accounts
  "account.enter": "visitor", // signing up and signing in, with an email address
  "account.stay": "visitor", // renewing a sign-in
  "account.join": "visitor", // with the link in an invitation
  "account.resetPassword": "visitor", // with the link in an email
  "account.setUp": "visitor", // the first administrator, whose link holds its own proof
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
    candidate: knowsJob,
    vendor: knowsJob,
    admin: () => true,
  }),
  "job.search": RECRUITER,
  "job.create": RECRUITER,
  "job.list": RECRUITER,
  "job.openAsStaff": on(job, { recruiter: isJobStaff }), // with notes, files and figures
  "job.manage": on(job, { recruiter: isJobStaff }),
  "job.viewFigures": on(job, { recruiter: isJobStaff }), // what it earns and costs
  "job.manageTeamMember": on(teamMember, { recruiter: (member, me) => isJobStaff(member.job, me) }),
  "job.hide": on(job, { recruiter: mayHideJob }), // to make it confidential, or open it again
  "job.assign": on(job, { recruiter: isJobOwner }),
  "job.delete": on(job, { recruiter: isJobOwner }),
  "job.apply": CANDIDATE,
  "job.save": CANDIDATE,
  "job.browseAsCandidate": CANDIDATE,
  "job.browseAsVendor": VENDOR,
  "job.submitCandidate": VENDOR,

  // Submissions, interviews and placements. "On the job" is explained at isJobStaff.
  "submission.list": RECRUITER,
  "submission.stats": ["candidate", "recruiter", "vendor"],
  "submission.view": on(submission, {
    recruiter: (record, me) => isJobStaff(record.job, me),
    candidate: (record, me) => record.candidate?.user_id === me.userId,
    vendor: (record, me) => record.submitted_by === me.userId,
  }),
  "submission.listOfJob": on(job, { recruiter: isJobStaff }),
  "submission.openAsStaff": on(submission, { recruiter: (record, me) => isJobStaff(record.job, me) }),
  "submission.manage": on(submission, { recruiter: (record, me) => isJobStaff(record.job, me) }),
  "submission.listOwn": CANDIDATE,
  "submission.withdraw": on(submission, {
    candidate: (record, me) => record.candidate?.user_id === me.userId,
    vendor: (record, me) => record.submitted_by === me.userId,
  }),
  "submission.listSent": VENDOR,

  "interview.list": ["candidate", "recruiter"],
  "interview.listOwn": CANDIDATE,
  "interview.schedule": on(submission, { recruiter: (record, me) => isJobStaff(record.job, me) }),
  "interview.view": on(interview, {
    recruiter: followsInterview,
    candidate: (record, me) => record.submission?.candidate?.user_id === me.userId,
  }),
  "interview.comment": on(interview, { recruiter: followsInterview }),
  "interview.edit": on(interview, {
    recruiter: (record, me) => isJobStaff(record.submission?.job, me),
    candidate: (record, me) => record.submission?.candidate?.user_id === me.userId,
  }),
  "interview.manage": on(interview, { recruiter: (record, me) => isJobStaff(record.submission?.job, me) }),

  "placement.list": ["candidate", "recruiter", "vendor"],
  "placement.view": on(placement, {
    recruiter: madePlacement,
    candidate: (record, me) => record.candidate?.user_id === me.userId,
    vendor: (record, me) => record.vendor_id === me.userId,
  }),
  "placement.create": on(submission, { recruiter: (record, me) => isJobStaff(record.job, me) }),
  "placement.manage": on(placement, { recruiter: madePlacement }),

  // People and clients
  "candidate.ownProfile": CANDIDATE,
  "candidate.list": RECRUITER,
  // All that their company knows of, see models/ownership.ts.
  "candidate.view": on(candidate, { recruiter: () => true }),
  "candidate.add": RECRUITER,
  "candidate.edit": on(candidate, { recruiter: (record, me) => looksAfterCandidate(me, record) }),
  "candidate.delete": on(candidate, {
    recruiter: (record, me) => looksAfterCandidate(me, record) && covers(me, record.created_by),
  }),
  "candidate.manageOwnPool": VENDOR,
  "candidate.managePooled": on(candidate, { vendor: madeIt }),
  "candidate.ownSkill": on(skill, { candidate: (record, me) => record.candidate?.user_id === me.userId }),
  "candidate.ownExperience": on(experience, { candidate: (record, me) => record.candidate?.user_id === me.userId }),
  "recruiter.ownProfile": RECRUITER,
  "recruiter.viewTeam": RECRUITER,
  "team.view": RECRUITER, // who is in it and who reports to whom, without private details
  "team.manage": RECRUITER,
  "department.manage": RECRUITER,
  "role.manage": RECRUITER,
  "report.view": RECRUITER,
  "ai.view": RECRUITER, // which AI does what for their company, and what they used of it themselves
  "ai.manage": RECRUITER, // the keys, models and limits of their own company, never of another one
  "company.editOwn": RECRUITER, // the name, address and other details of their own company
  "company.manage": RECRUITER, // which companies there are, for whoever runs the app
  "demo.open": RECRUITER, // the demo data, for whoever runs the app
  "calendarAccount.own": RECRUITER,
  "vendor.ownProfile": VENDOR,
  "client.list": RECRUITER,
  "client.create": RECRUITER,
  "client.view": on(client, { recruiter: looksAfterClient }),
  "client.manage": on(client, { recruiter: looksAfterClient }),
  "client.delete": on(client, { recruiter: (record, me) => covers(me, record.created_by) }),
  "client.contacts": RECRUITER,
  "client.addContact": RECRUITER,

  // Everyday tools
  "task.list": RECRUITER,
  "task.create": RECRUITER,
  "task.manage": on(task, { recruiter: mayHandleTask }),
  "calendar.own": EVERYONE_SIGNED_IN,
  "calendar.manageEvent": on(calendarEvent, {
    candidate: madeIt,
    recruiter: madeIt,
    vendor: madeIt,
    admin: madeIt,
  }),
  "ticket.list": EVERYONE_SIGNED_IN,
  "ticket.create": EVERYONE_SIGNED_IN,
  "ticket.assign": STAFF,
  "ticket.view": on(ticket, {
    candidate: reportedIt,
    recruiter: looksAfterTicket,
    vendor: reportedIt,
    admin: () => true,
  }),
  "ticket.manage": on(ticket, {
    recruiter: looksAfterTicket,
    admin: () => true,
  }),
  "ticket.delete": on(ticket, {
    recruiter: (record, me) => [record.reporter_id, record.assignee_id].includes(me.userId),
    admin: () => true,
  }),
  "settings.payRatePrompt": RECRUITER,

  // Emails to candidates. Everyone sees those that went out in their own name.
  "email.list": RECRUITER,
  "email.send": RECRUITER,
  "email.manage": on(sentEmail, { recruiter: (record, me) => record.owner_id === me.userId }),

  // Automations. What one may react to and send follows the rules above, for its owner.
  "automation.use": RECRUITER,
  "automation.manage": on(automation, { recruiter: madeIt }),
  "automation.copy": on(automation, { recruiter: (record, me) => madeIt(record, me) || record.is_shared }),
  "automation.manageConnection": on(automationConnection, { recruiter: madeIt }),
  "automation.manageEventType": on(automationEventType, { recruiter: madeIt }),
  "automation.manageTemplate": on(automationTemplate, { recruiter: madeIt }),
  "automation.manageOutput": on(automationOutput, {
    recruiter: (record, me) => record.run?.automation?.created_by === me.userId,
  }),
  // What someone did themselves, and what reached their automations.
  "automationEvent.view": on(automationEvent, {
    recruiter: (record, me) =>
      record.actor_id === me.userId || !!record.runs?.some(({ automation: by }) => by?.created_by === me.userId),
  }),
  "automation.manageRun": on(automationRun, { recruiter: (record, me) => record.automation?.created_by === me.userId }),
} as const satisfies Record<string, Audience>;

export type RuleName = keyof typeof RULES;
