import type { Reach } from "../models/TeamRole";
import type { RuleName } from "./rules";

interface Permission {
  /** The part of the app it is shown under. */
  group: string;
  label: string;
  description: string;
  /** What someone needs to see before this makes sense. Always given along with it. */
  needs?: readonly PermissionKey[];
  /** What it opens. A rule that no permission names is open to the whole team. */
  rules: readonly RuleName[];
}

export type PermissionKey =
  | "jobs.view"
  | "jobs.create"
  | "jobs.edit"
  | "jobs.delete"
  | "candidates.view"
  | "candidates.edit"
  | "candidates.delete"
  | "candidates.email"
  | "submissions.view"
  | "submissions.edit"
  | "interviews.view"
  | "interviews.edit"
  | "placements.view"
  | "placements.edit"
  | "clients.view"
  | "clients.edit"
  | "clients.delete"
  | "pay.view"
  | "reports.view"
  | "events.use"
  | "users.manage"
  | "roles.manage"
  | "ai.manage"
  | "company.edit"
  | "companies.manage";

/**
 * Everything a role can allow, in the order in which it is shown. Each entry is
 * something the server really checks, so the list grows with the app and not by hand.
 */
export const PERMISSIONS: Record<PermissionKey, Permission> = {
  "jobs.view": {
    group: "Jobs",
    label: "View Jobs",
    description: "Open jobs with their notes, files and team",
    rules: ["job.list", "job.search", "job.view", "job.openAsStaff"],
  },
  "jobs.create": {
    group: "Jobs",
    label: "Create Jobs",
    description: "Add jobs, also from a file or a text",
    needs: ["jobs.view"],
    rules: ["job.create"],
  },
  "jobs.edit": {
    group: "Jobs",
    label: "Edit Jobs",
    description: "Change jobs, their status, their team and who they are assigned to",
    needs: ["jobs.view"],
    rules: ["job.manage", "job.manageTeamMember", "job.assign", "job.hide"],
  },
  "jobs.delete": {
    group: "Jobs",
    label: "Delete Jobs",
    description: "Delete jobs for good",
    needs: ["jobs.view"],
    rules: ["job.delete"],
  },
  "candidates.view": {
    group: "Candidates",
    label: "View Candidates",
    description: "Search candidates and open their profiles and resumes",
    rules: ["candidate.list", "candidate.view"],
  },
  "candidates.edit": {
    group: "Candidates",
    label: "Add and Edit Candidates",
    description: "Add candidates and change their profiles",
    needs: ["candidates.view"],
    rules: ["candidate.add", "candidate.edit"],
  },
  "candidates.delete": {
    group: "Candidates",
    label: "Delete Candidates",
    description: "Delete candidates who were added by the team",
    needs: ["candidates.view"],
    rules: ["candidate.delete"],
  },
  "candidates.email": {
    group: "Candidates",
    label: "Email Candidates",
    description: "Write to candidates from the Email Center",
    needs: ["candidates.view"],
    rules: ["email.list", "email.send", "email.manage"],
  },
  "submissions.view": {
    group: "Submissions",
    label: "View Submissions",
    description: "See who applied and how far they are",
    rules: ["submission.list", "submission.stats", "submission.listOfJob", "submission.view", "submission.openAsStaff"],
  },
  "submissions.edit": {
    group: "Submissions",
    label: "Edit Submissions",
    description: "Review submissions, change their status and make offers",
    needs: ["submissions.view"],
    rules: ["submission.manage"],
  },
  "interviews.view": {
    group: "Interviews",
    label: "View Interviews",
    description: "See interviews and add notes and feedback",
    rules: ["interview.list", "interview.view", "interview.comment"],
  },
  "interviews.edit": {
    group: "Interviews",
    label: "Schedule Interviews",
    description: "Schedule, move and cancel interviews",
    needs: ["interviews.view"],
    rules: ["interview.schedule", "interview.edit", "interview.manage"],
  },
  "placements.view": {
    group: "Placements",
    label: "View Placements",
    description: "See who started where and when",
    rules: ["placement.list", "placement.view"],
  },
  "placements.edit": {
    group: "Placements",
    label: "Edit Placements",
    description: "Create placements with their pay and change them",
    needs: ["placements.view", "pay.view"],
    rules: ["placement.create", "placement.manage"],
  },
  "clients.view": {
    group: "Business Partners",
    label: "View Business Partners",
    description: "Open clients, leads and vendors with their contacts",
    rules: ["client.list", "client.view", "client.contacts"],
  },
  "clients.edit": {
    group: "Business Partners",
    label: "Add and Edit Business Partners",
    description: "Add clients, leads and vendors and change them",
    needs: ["clients.view"],
    rules: ["client.create", "client.manage", "client.addContact"],
  },
  "clients.delete": {
    group: "Business Partners",
    label: "Delete Business Partners",
    description: "Delete business partners for good",
    needs: ["clients.view"],
    rules: ["client.delete"],
  },
  "pay.view": {
    group: "Rates and Reports",
    label: "View Rates and Margins",
    description: "See bill rates, commission, margins and what candidates earn or ask for",
    rules: ["job.viewFigures"],
  },
  "reports.view": {
    group: "Rates and Reports",
    label: "View Reports",
    description: "Open the reports with revenue and placements",
    needs: ["pay.view"],
    rules: ["report.view"],
  },
  "events.use": {
    group: "Extensibility",
    label: "Use Events and Integrations",
    description: "Create events, AI agents, templates, mappings and connections",
    rules: [
      "automation.use",
      "automation.manage",
      "automation.copy",
      "automation.manageConnection",
      "automation.manageEventType",
      "automation.manageTemplate",
      "automation.manageOutput",
      "automationEvent.view",
      "automation.manageRun",
    ],
  },
  "users.manage": {
    group: "Administration",
    label: "Manage Users",
    description: "Invite and deactivate users, and change their role, department and manager",
    rules: ["team.manage", "department.manage"],
  },
  "roles.manage": {
    group: "Administration",
    label: "Manage Roles",
    description: "Create roles and choose what they allow",
    rules: ["role.manage"],
  },
  "ai.manage": {
    group: "Administration",
    label: "Manage AI Models",
    description: "Add API keys, choose which AI model does what, set limits and see what it costs",
    rules: ["ai.manage"],
  },
  "company.edit": {
    group: "Administration",
    label: "Edit Company Profile",
    description: "Change the company's name, address, contact details and tax ID, and its placement types",
    rules: ["company.editOwn"],
  },
  "companies.manage": {
    group: "Administration",
    label: "Manage Companies",
    description: "See which companies use the app and whether they may use our AI key, and open the demo data",
    rules: ["company.manage", "demo.open"],
  },
};

export const PERMISSION_KEYS = Object.keys(PERMISSIONS) as PermissionKey[];

const PERMISSION_OF = new Map(
  PERMISSION_KEYS.flatMap((key) => PERMISSIONS[key].rules.map((rule) => [rule, key] as const)),
);

/** What a member of the team needs for this rule, or undefined when it is open to all of them. */
export const permissionFor = (rule: RuleName): PermissionKey | undefined => PERMISSION_OF.get(rule);

/** These permissions with all they need, in the usual order. Unknown ones are left out. */
export const withNeeds = (keys: readonly string[]): PermissionKey[] => {
  const wanted = new Set(keys);
  for (const key of PERMISSION_KEYS) {
    const { needs } = PERMISSIONS[key];
    if (wanted.has(key)) needs?.forEach((needed) => wanted.add(needed));
  }
  return PERMISSION_KEYS.filter((key) => wanted.has(key));
};

interface ReadyRole {
  name: string;
  description: string;
  reach: Reach;
  permissions: PermissionKey[];
  is_default?: boolean;
  is_administrator?: boolean;
}

/** The rights over people, roles, companies and what AI costs, which nobody can give who doesn't hold them. */
export const ADMINISTRATION = PERMISSION_KEYS.filter((key) => PERMISSIONS[key].group === "Administration");
const RECRUITING = PERMISSION_KEYS.filter((key) => !ADMINISTRATION.includes(key));

/** The roles every company starts with. "Recruiter" allows what every recruiter could do before there were roles. */
export const READY_ROLES: ReadyRole[] = [
  {
    name: "Administrator",
    description: "Sees everything and manages users, roles and departments",
    reach: "all",
    permissions: PERMISSION_KEYS,
    is_administrator: true,
  },
  {
    name: "HR Manager",
    description: "Manages users and departments, and follows hiring across the company",
    reach: "all",
    permissions: [
      "jobs.view",
      "candidates.view",
      "submissions.view",
      "interviews.view",
      "interviews.edit",
      "placements.view",
      "pay.view",
      "reports.view",
      "users.manage",
    ],
  },
  {
    name: "Team Lead",
    description: "Recruits, and sees the work of everyone who reports to them",
    reach: "team",
    permissions: RECRUITING,
  },
  {
    name: "Account Manager",
    description: "Looks after clients, their jobs and their placements",
    reach: "own",
    permissions: withNeeds([
      "jobs.create",
      "jobs.edit",
      "candidates.view",
      "submissions.edit",
      "interviews.edit",
      "placements.edit",
      "clients.edit",
      "reports.view",
    ]),
  },
  {
    name: "Recruiter",
    description: "Works on their own jobs, submissions, interviews and placements",
    reach: "own",
    permissions: RECRUITING,
    is_default: true,
  },
  {
    name: "Interviewer",
    description: "Holds interviews and gives feedback",
    reach: "own",
    permissions: ["interviews.view"],
  },
];
