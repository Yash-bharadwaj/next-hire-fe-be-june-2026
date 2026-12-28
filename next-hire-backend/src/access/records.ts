import { Op, type WhereOptions } from "sequelize";
import {
  Automation,
  AutomationConnection,
  AutomationEvent,
  AutomationEventType,
  AutomationRun,
  AutomationStep,
  AutomationTemplate,
  BusinessPartner,
  CalendarEvent,
  Candidate,
  CandidateSkill,
  Experience,
  Interview,
  Job,
  JobTeamMember,
  Placement,
  SentEmail,
  Submission,
  Task,
  Ticket,
} from "../models";
import { createError } from "../middleware/errorHandler";
import { JOB_STAFF_FIELDS } from "../utils/jobPermissions";
import { isUuid } from "../utils/uuid";
import type { PermissionKey } from "./permissionList";
import type { Role, Viewer } from "./viewer";

/** Says whether a record belongs to this person. */
type Belongs<T> = (record: T, viewer: Viewer) => boolean;

/** A kind of record that rules can be about. */
export interface RecordKind<T extends { id: string }> {
  /** How it is called in messages. */
  label: string;
  /** Its id in a route such as "/jobs/:jobId", or in the request as "job_id". A plain ":id" works too. */
  param: string;
  /** The names it goes by in responses: one of them, and a list. */
  sentAs: readonly [one: string, list: string];
  /** Loads only what `Belongs` needs to decide. */
  load: (where: WhereOptions) => Promise<T[]>;
  /** A readable number that a route takes in place of the id. */
  numberField?: string;
  /** The job it belongs to. To whoever may not know of that job, the record doesn't exist either. */
  jobOf?: (record: T) => string | undefined;
}

/** "These people, on the records that belong to them." */
export interface RecordRule {
  roles: readonly Role[];
  /** What someone in the team needs on top. Filled in from the list of permissions. */
  permission?: PermissionKey;
  param: string;
  sentAs: readonly [one: string, list: string];
  /** Loads records of this kind to ask `belongs` about, so several rules can judge them after one query. */
  load: (ids: string[]) => Promise<{ id: string }[]>;
  belongs: (viewer: Viewer, record: { id: string }) => boolean;
  isAllowed: (viewer: Viewer, id: string) => Promise<boolean>;
  /** Throws 404 when there is no such record and 403 when it isn't theirs. */
  assertAllowed: (viewer: Viewer, id: string) => Promise<void>;
}

const JOB_FIELDS = ["id", ...JOB_STAFF_FIELDS];
// Made anew each time: Sequelize mixes up two includes that are the same object.
const theJob = () => ({ model: Job, as: "job", attributes: JOB_FIELDS });
const theCandidate = () => ({ model: Candidate, as: "candidate", attributes: ["id", "user_id"] });

export const job: RecordKind<Job> = {
  label: "job",
  param: "job",
  sentAs: ["job", "jobs"],
  load: (where) => Job.findAll({ where, attributes: JOB_FIELDS }),
  jobOf: ({ id }) => id,
};

export const teamMember: RecordKind<JobTeamMember> = {
  label: "team member",
  param: "teamMember",
  sentAs: ["teamMember", "teamMembers"],
  load: (where) => JobTeamMember.findAll({ where, attributes: ["id"], include: [theJob()] }),
  jobOf: (record) => record.job?.id,
};

export const submission: RecordKind<Submission> = {
  label: "submission",
  param: "submission",
  sentAs: ["submission", "submissions"],
  load: (where) =>
    Submission.findAll({ where, attributes: ["id", "submitted_by"], include: [theJob(), theCandidate()] }),
  jobOf: (record) => record.job?.id,
};

export const interview: RecordKind<Interview> = {
  label: "interview",
  param: "interview",
  sentAs: ["interview", "interviews"],
  load: (where) =>
    Interview.findAll({
      where,
      attributes: ["id", "interviewer_id"],
      include: [{ model: Submission, as: "submission", attributes: ["id"], include: [theJob(), theCandidate()] }],
    }),
  jobOf: (record) => record.submission?.job?.id,
};

export const placement: RecordKind<Placement> = {
  label: "placement",
  param: "placement",
  sentAs: ["placement", "placements"],
  numberField: "placement_id",
  load: (where) =>
    Placement.findAll({
      where,
      attributes: ["id", "job_id", "recruiter_id", "vendor_id"],
      include: [theCandidate()],
    }),
  jobOf: (record) => record.job_id,
};

export const client: RecordKind<BusinessPartner> = {
  label: "business partner",
  param: "client",
  sentAs: ["businessPartner", "businessPartners"],
  load: (where) => BusinessPartner.findAll({ where, attributes: ["id", "created_by", "assigned_to"] }),
};

export const task: RecordKind<Task> = {
  label: "task",
  param: "task",
  sentAs: ["task", "tasks"],
  load: (where) =>
    Task.findAll({
      where,
      attributes: ["id", "created_by", "assigned_to"],
      include: [
        theJob(),
        { model: Submission, as: "submission", attributes: ["id"], include: [theJob()] },
        { model: BusinessPartner, as: "businessPartner", attributes: ["id", "created_by", "assigned_to"] },
      ],
    }),
  jobOf: (record) => (record.job ?? record.submission?.job)?.id,
};

export const candidate: RecordKind<Candidate> = {
  label: "candidate",
  param: "candidate",
  sentAs: ["candidate", "candidates"],
  load: (where) => Candidate.findAll({ where, attributes: ["id", "user_id", "created_by", "company_id"] }),
};

export const skill: RecordKind<CandidateSkill> = {
  label: "skill",
  param: "skill",
  sentAs: ["skill", "skills"],
  load: (where) => CandidateSkill.findAll({ where, attributes: ["id"], include: [theCandidate()] }),
};

export const experience: RecordKind<Experience> = {
  label: "experience",
  param: "experience",
  sentAs: ["experience", "experiences"],
  load: (where) => Experience.findAll({ where, attributes: ["id"], include: [theCandidate()] }),
};

export const ticket: RecordKind<Ticket> = {
  label: "ticket",
  param: "ticket",
  sentAs: ["ticket", "tickets"],
  load: (where) => Ticket.findAll({ where, attributes: ["id", "reporter_id", "assignee_id"] }),
};

export const sentEmail: RecordKind<SentEmail> = {
  label: "email",
  param: "email",
  sentAs: ["sent_email", "sent_emails"],
  load: (where) => SentEmail.findAll({ where, attributes: ["id", "owner_id"] }),
};

export const calendarEvent: RecordKind<CalendarEvent> = {
  label: "event",
  param: "event",
  sentAs: ["event", "events"],
  load: (where) => CalendarEvent.findAll({ where, attributes: ["id", "created_by"] }),
};

export const automation: RecordKind<Automation> = {
  label: "event",
  param: "automation",
  sentAs: ["automation", "automations"],
  load: (where) => Automation.findAll({ where, attributes: ["id", "created_by", "is_shared"] }),
};

export const automationConnection: RecordKind<AutomationConnection> = {
  label: "connection",
  param: "connection",
  sentAs: ["connection", "connections"],
  load: (where) => AutomationConnection.findAll({ where, attributes: ["id", "created_by"] }),
};

export const automationEventType: RecordKind<AutomationEventType> = {
  label: "trigger",
  param: "eventType",
  sentAs: ["eventType", "eventTypes"],
  load: (where) => AutomationEventType.findAll({ where, attributes: ["id", "created_by"] }),
};

export const automationTemplate: RecordKind<AutomationTemplate> = {
  label: "template",
  param: "template",
  sentAs: ["template", "templates"],
  load: (where) => AutomationTemplate.findAll({ where, attributes: ["id", "created_by"] }),
};

export const automationRun: RecordKind<AutomationRun> = {
  label: "run",
  param: "run",
  sentAs: ["run", "runs"],
  load: (where) =>
    AutomationRun.findAll({
      where,
      attributes: ["id"],
      include: [{ model: Automation, as: "automation", attributes: ["id", "created_by"] }],
    }),
};

export const automationOutput: RecordKind<AutomationStep> = {
  label: "output",
  param: "output",
  sentAs: ["output", "outputs"],
  load: (where) =>
    AutomationStep.findAll({
      where,
      attributes: ["id"],
      include: [
        {
          model: AutomationRun,
          as: "run",
          attributes: ["id"],
          include: [{ model: Automation, as: "automation", attributes: ["id", "created_by"] }],
        },
      ],
    }),
};

export const automationEvent: RecordKind<AutomationEvent> = {
  label: "activity",
  param: "automationEvent",
  sentAs: ["automationEvent", "automationEvents"],
  load: (where) =>
    AutomationEvent.findAll({
      where,
      attributes: ["id", "actor_id"],
      include: [
        {
          model: AutomationRun,
          as: "runs",
          attributes: ["id"],
          include: [{ model: Automation, as: "automation", attributes: ["id", "created_by"] }],
        },
      ],
    }),
};

/** Permissions are for the team. Candidates and vendors have none, and need none. */
export const hasPermission = ({ role, permissions }: Viewer, permission?: PermissionKey) =>
  role !== "recruiter" || !permission || permissions.has(permission);

/** One rule about one kind of record: which roles, and for each of them which records. */
export const on = <T extends { id: string }>(
  { label, param, sentAs, load, numberField, jobOf }: RecordKind<T>,
  who: Partial<Record<Role, Belongs<T>>>,
): RecordRule => {
  const find = async (id: string): Promise<T | undefined> => {
    // Anything that doesn't look like an id can only be a number, or Postgres refuses the query.
    const where = [...(isUuid(id) ? [{ id }] : []), ...(numberField ? [{ [numberField]: id }] : [])];
    return where.length > 0 ? (await load({ [Op.or]: where }))[0] : undefined;
  };
  const isHidden = (viewer: Viewer, record: T) => viewer.hiddenJobs.has(jobOf?.(record) ?? "");
  const rule: RecordRule = {
    roles: Object.keys(who) as Role[],
    param,
    sentAs,
    load: (ids) => load({ id: ids }),
    belongs: (viewer, record) => hasPermission(viewer, rule.permission) && !!who[viewer.role]?.(record as T, viewer),
    isAllowed: async (viewer, id) => {
      const record = await find(id);
      return !!record && rule.belongs(viewer, record);
    },
    assertAllowed: async (viewer, id) => {
      const record = await find(id);
      const isAllowed = !!record && rule.belongs(viewer, record);
      if (!record || (!isAllowed && isHidden(viewer, record))) {
        throw createError(`${label.charAt(0).toUpperCase()}${label.slice(1)} not found`, 404);
      }
      if (!isAllowed) throw createError(`You don't have access to this ${label}`, 403);
    },
  };
  return rule;
};
