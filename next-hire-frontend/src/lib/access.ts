/** The rules this app asks about. What they mean is decided by the server, in src/access/rules.ts. */
export const RULE_NAMES = [
  "account.own",
  "ai.manage",
  "ai.view",
  "automation.manage",
  "automation.manageConnection",
  "automation.manageOutput",
  "automation.manageRun",
  "automation.manageTemplate",
  "automation.use",
  "candidate.add",
  "candidate.delete",
  "candidate.edit",
  "candidate.manageOwnPool",
  "candidate.ownProfile",
  "candidate.view",
  "client.addContact",
  "client.delete",
  "client.create",
  "client.list",
  "client.manage",
  "client.view",
  "company.editOwn",
  "company.manage",
  "demo.open",
  "department.manage",
  "email.list",
  "interview.comment",
  "interview.list",
  "interview.manage",
  "interview.schedule",
  "job.apply",
  "job.assign",
  "job.browse",
  "job.browseAsCandidate",
  "job.browseAsVendor",
  "job.create",
  "job.delete",
  "job.hide",
  "job.list",
  "job.manage",
  "job.search",
  "job.submitCandidate",
  "job.viewFigures",
  "placement.create",
  "placement.list",
  "placement.manage",
  "recruiter.viewTeam",
  "report.view",
  "role.manage",
  "submission.list",
  "submission.listOwn",
  "submission.listSent",
  "submission.manage",
  "submission.stats",
  "submission.withdraw",
  "task.list",
  "task.manage",
  "team.manage",
  "team.view",
  "ticket.assign",
  "ticket.delete",
  "ticket.list",
  "ticket.manage",
] as const;

export type RuleName = (typeof RULE_NAMES)[number];

/** Anything the server sends together with what this person may do with it. */
export interface WithAccess {
  may?: string[];
}

/**
 * Whether the server lets this person do something with this record, or, asked
 * about the signed-in person, whether they can do it at all.
 */
export const isAllowed = (subject: WithAccess | null | undefined, rule: RuleName) =>
  subject?.may?.includes(rule) ?? false;
