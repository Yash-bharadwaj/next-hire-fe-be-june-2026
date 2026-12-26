// The one list of statuses and their colours. Every chip, filter list and menu
// reads its text and colour from here, so a status looks the same everywhere.

export type Tone = "gray" | "green" | "emerald" | "blue" | "indigo" | "purple" | "yellow" | "orange" | "red";

export const TONE_CLASSES: Record<Tone, string> = {
  gray: "border-border bg-muted text-foreground",
  green: "border-green-200 bg-green-100 text-green-800",
  emerald: "border-emerald-200 bg-emerald-100 text-emerald-800",
  blue: "border-blue-200 bg-blue-100 text-blue-800",
  indigo: "border-indigo-200 bg-indigo-100 text-indigo-800",
  purple: "border-purple-200 bg-purple-100 text-purple-800",
  yellow: "border-yellow-200 bg-yellow-100 text-yellow-800",
  orange: "border-orange-200 bg-orange-100 text-orange-800",
  red: "border-red-200 bg-red-100 text-red-800",
};

export const TONE_DOTS: Record<Tone, string> = {
  gray: "bg-gray-400",
  green: "bg-green-400",
  emerald: "bg-emerald-400",
  blue: "bg-blue-400",
  indigo: "bg-indigo-400",
  purple: "bg-purple-400",
  yellow: "bg-yellow-400",
  orange: "bg-orange-400",
  red: "bg-red-400",
};

export interface StatusMeta {
  label: string;
  tone: Tone;
}

const define = <K extends string>(entries: Record<K, [label: string, tone: Tone]>) =>
  Object.fromEntries(
    Object.entries<[string, Tone]>(entries).map(([value, [label, tone]]) => [value, { label, tone }]),
  ) as Record<K, StatusMeta>;

export const STATUS = {
  submission: define({
    // Stages a recruiter moves a candidate through
    new_candidate: ["Pipeline", "gray"],
    initial_scanning: ["Initial Scanning", "blue"],
    first_round: ["First Round", "purple"],
    technical_round: ["Technical Manager Round", "yellow"],
    final_round: ["Final Round", "orange"],
    // Stages candidates and vendors see
    sourcing: ["Sourcing", "gray"],
    submitted: ["Submitted", "blue"],
    under_review: ["Under Review", "yellow"],
    shortlisted: ["Shortlisted", "green"],
    interview_scheduled: ["Interview Scheduled", "purple"],
    interviewed: ["Interviewed", "indigo"],
    offered: ["Offered", "emerald"],
    hired: ["Hired", "green"],
    rejected: ["Rejected", "red"],
    withdrawn: ["Withdrawn", "gray"],
  }),
  job: define({
    draft: ["Draft", "gray"],
    active: ["Active", "green"],
    paused: ["Paused", "yellow"],
    closed: ["Closed", "red"],
  }),
  jobType: define({
    full_time: ["Full-time", "green"],
    part_time: ["Part-time", "yellow"],
    contract: ["Contract", "blue"],
    temporary: ["Temporary", "orange"],
  }),
  priority: define({
    low: ["Low", "blue"],
    medium: ["Medium", "yellow"],
    normal: ["Normal", "gray"],
    high: ["High", "red"],
    urgent: ["Urgent", "red"],
  }),
  interview: define({
    scheduled: ["Scheduled", "blue"],
    in_progress: ["In Progress", "yellow"],
    completed: ["Completed", "green"],
    cancelled: ["Cancelled", "red"],
    no_show: ["No Show", "gray"],
  }),
  interviewType: define({
    phone: ["Phone", "blue"],
    video: ["Video", "purple"],
    in_person: ["In Person", "green"],
    technical: ["Technical", "orange"],
    behavioral: ["Behavioral", "indigo"],
  }),
  placement: define({
    active: ["Active", "green"],
    completed: ["Completed", "blue"],
    terminated: ["Terminated", "red"],
    on_hold: ["On Hold", "yellow"],
  }),
  placementType: define({
    permanent: ["Permanent", "green"],
    contract: ["Contract", "blue"],
    temporary: ["Temporary", "orange"],
    temp_to_perm: ["Temp to Perm", "purple"],
  }),
  workArrangement: define({
    onsite: ["On-site", "blue"],
    remote: ["Remote", "green"],
    hybrid: ["Hybrid", "purple"],
  }),
  onboarding: define({
    pending: ["Pending", "yellow"],
    in_progress: ["In Progress", "blue"],
    completed: ["Completed", "green"],
  }),
  renewal: define({
    pending: ["Pending", "yellow"],
    renewed: ["Renewed", "green"],
    not_renewed: ["Not Renewed", "red"],
  }),
  partner: define({
    active: ["Active", "green"],
    prospect: ["Prospect", "blue"],
    inactive: ["Inactive", "gray"],
    on_hold: ["On Hold", "yellow"],
  }),
  partnerType: define({
    lead_client: ["Lead & Client", "purple"],
    lead: ["Lead", "green"],
    client: ["Client", "blue"],
    vendor: ["Vendor", "orange"],
    partner: ["Partner", "gray"],
  }),
  availability: define({
    available: ["Available", "green"],
    interviewing: ["Interviewing", "yellow"],
    not_available: ["Not Available", "red"],
  }),
  user: define({
    active: ["Active", "green"],
    invited: ["Invited", "yellow"],
    deactivated: ["Deactivated", "gray"],
    pending: ["Pending", "yellow"],
    inactive: ["Inactive", "gray"],
    suspended: ["Suspended", "red"],
    trashed: ["Trashed", "red"],
  }),
  task: define({
    not_started: ["Not Started", "gray"],
    in_progress: ["In Progress", "blue"],
    completed: ["Completed", "green"],
    not_applicable: ["Not Applicable", "gray"],
  }),
  ticket: define({
    open: ["Open", "red"],
    "in-progress": ["In Progress", "yellow"],
    resolved: ["Resolved", "green"],
    closed: ["Closed", "gray"],
  }),
  /** One event going through an automation. */
  automationRun: define({
    waiting: ["Waiting", "blue"],
    retrying: ["Trying Again", "yellow"],
    to_approve: ["Waits for Your Yes", "purple"],
    done: ["Done", "green"],
    failed: ["Failed", "red"],
    skipped: ["Not Done", "gray"],
    not_met: ["Conditions Not Met", "gray"],
    // An event that no automation was waiting for.
    unused: ["Nothing to Do", "gray"],
  }),
  /** Integrations, templates, events and other things that are simply on or off. */
  connection: define({
    connected: ["Connected", "green"],
    attention: ["Needs Attention", "red"],
    untested: ["Not Used Yet", "yellow"],
    off: ["Off", "gray"],
  }),
  setup: define({
    active: ["Active", "green"],
    published: ["Published", "green"],
    connected: ["Connected", "green"],
    paused: ["Paused", "yellow"],
    pending: ["Pending", "yellow"],
    draft: ["Draft", "gray"],
    inactive: ["Inactive", "gray"],
    disconnected: ["Not Connected", "gray"],
    archived: ["Archived", "gray"],
    failed: ["Failed", "red"],
  }),
};

export type StatusKind = keyof typeof STATUS;

/** "in_progress" or "in-progress" -> "In Progress", for values not in the list. */
export const humanize = (value: string): string =>
  value
    .replace(/[_-]+/g, " ")
    .trim()
    .replace(/\b[a-z]/g, (letter) => letter.toUpperCase());

export const getStatus = (kind: StatusKind, value?: string | null): StatusMeta => {
  if (!value) return { label: "Not Set", tone: "gray" };
  const entries: Record<string, StatusMeta> = STATUS[kind];
  return entries[value] ?? entries[value.toLowerCase()] ?? { label: humanize(value), tone: "gray" };
};

export const getStatusLabel = (kind: StatusKind, value?: string | null): string => getStatus(kind, value).label;

/** The entries of one kind as dropdown choices, in the order listed above. */
export const statusOptions = <K extends StatusKind>(kind: K) =>
  (Object.entries(STATUS[kind]) as [Extract<keyof (typeof STATUS)[K], string>, StatusMeta][]).map(
    ([value, { label }]) => ({ value, label }),
  );

/** Choices for lists where a person picks one of three priorities. */
export const PRIORITY_OPTIONS = ["high", "medium", "low"].map((value) => ({
  value,
  label: getStatusLabel("priority", value),
}));

export const JOB_TYPE_OPTIONS = statusOptions("jobType");

export const REMOTE_OPTIONS = [{ value: "remote", label: "Remote Friendly" }];

/** Which partner type chip to show for a business partner. */
export const partnerTypeOf = (partner: { is_lead?: boolean; is_client?: boolean; is_vendor?: boolean }): string => {
  if (partner.is_lead && partner.is_client) return "lead_client";
  if (partner.is_lead) return "lead";
  if (partner.is_client) return "client";
  return partner.is_vendor ? "vendor" : "partner";
};

/** Colour for a match or AI score out of 100. */
export const scoreTone = (score: number): Tone => {
  if (score >= 70) return "green";
  if (score >= 45) return "blue";
  return score >= 20 ? "yellow" : "gray";
};

/** Submissions that nobody works on any more. */
export const FINISHED_STATUSES = ["rejected", "withdrawn", "hired"];
