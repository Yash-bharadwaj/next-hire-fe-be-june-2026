import type { AutomationAttributes } from "../models/Automation";
import type { Condition, Timing } from "./types";

/**
 * Ready-made automations. Each opens in the editor filled in, and is the
 * person's own once they save it. One that uses another system still needs the
 * connection, because only the person knows where their data has to go, and one
 * that starts an AI agent needs one of the person's agents.
 */
export interface Idea extends Pick<AutomationAttributes, "name" | "event_type" | "actions"> {
  key: string;
  /** The problem that it takes away. */
  problem: string;
  timing?: Timing;
  conditions?: Condition[];
}

const CANDIDATE = "{{candidate.first_name}} {{candidate.last_name}}";
const FOR_JOB = `${CANDIDATE} for {{job.title}}`;

export const IDEAS: Idea[] = [
  {
    key: "waiting-candidate",
    problem: "Good candidates drop out while they wait",
    name: "Remind me of waiting candidates",
    event_type: "submission.waiting",
    timing: { amount: 3, unit: "days", direction: "after" },
    actions: [
      {
        kind: "task",
        to: "me",
        title: `Decide about ${FOR_JOB}`,
        text: "Nothing has happened with this submission for some time. Move it on, or tell the candidate why it takes longer.",
        priority: "high",
        due_in_days: 1,
      },
    ],
  },
  {
    key: "screen-applicants",
    problem: "Applications pile up unread",
    name: "Screen every applicant",
    event_type: "submission.created",
    actions: [{ kind: "agent", agent_id: "", keep: [] }],
  },
  {
    key: "quiet-job",
    problem: "A job goes cold and nobody notices",
    name: "Tell me about jobs without submissions",
    event_type: "job.quiet",
    timing: { amount: 7, unit: "days", direction: "after" },
    actions: [{ kind: "notice", to: "me", title: "{{job.title}} gets no submissions any more" }],
  },
  {
    key: "prepare-interview",
    problem: "Interviews are missed or badly prepared",
    name: "Prepare interviews the day before",
    event_type: "interview.time",
    timing: { amount: 1, unit: "days", direction: "before" },
    conditions: [{ field: "interview.status", operator: "is", value: "scheduled" }],
    actions: [
      {
        kind: "task",
        to: "recruiter",
        title: `Prepare the interview with ${CANDIDATE}`,
        text: "{{job.title}}, {{interview.scheduled_at}}. Ask the candidate whether they are ready, and check the place or the link.",
        priority: "high",
        due_in_days: 0,
      },
    ],
  },
  {
    key: "ask-feedback",
    problem: "Feedback about interviews comes late",
    name: "Ask for feedback after an interview",
    event_type: "interview.time",
    timing: { amount: 2, unit: "hours", direction: "after" },
    actions: [
      {
        kind: "task",
        to: "recruiter",
        title: `Ask for feedback about ${CANDIDATE}`,
        text: "The interview for {{job.title}} was at {{interview.scheduled_at}}.",
        priority: "medium",
        due_in_days: 1,
      },
    ],
  },
  {
    key: "interview-done",
    problem: "Submissions show an old status",
    name: "Move a submission on after its interview",
    event_type: "interview.completed",
    conditions: [{ field: "submission.status", operator: "is", value: "interview_scheduled" }],
    actions: [{ kind: "change", field: "submission.status", value: "interviewed" }],
  },
  {
    key: "missed-interview",
    problem: "A missed interview is forgotten",
    name: "Call candidates who missed their interview",
    event_type: "interview.no_show",
    actions: [
      {
        kind: "task",
        to: "recruiter",
        title: `Call ${CANDIDATE} about the missed interview`,
        text: "It was for {{job.title}}, at {{interview.scheduled_at}}. Find a new time, or close the submission.",
        priority: "high",
        due_in_days: 0,
      },
    ],
  },
  {
    key: "candidate-withdrew",
    problem: "A candidate withdraws and nobody looks for another",
    name: "Tell me when a candidate withdraws",
    event_type: "submission.withdrawn",
    actions: [
      {
        kind: "task",
        to: "recruiter",
        title: "Find another candidate for {{job.title}}",
        text: `${CANDIDATE} withdrew. Ask why, and tell the client if they were waiting for an interview or an answer.`,
        priority: "high",
        due_in_days: 0,
      },
    ],
  },
  {
    key: "thank-applicant",
    problem: "Applicants hear nothing after they apply",
    name: "Thank candidates for applying",
    event_type: "submission.created",
    actions: [
      {
        kind: "email",
        to: "candidate",
        title: "We received your application for {{job.title}}",
        text: "Hello {{candidate.first_name}},\n\nThank you for applying for {{job.title}} at {{job.company_name}}. We are reading your application and will write to you when there is news.\n\nIf you have a question in the meantime, answer this email.\n\nKind regards,\n{{job.recruiter}}",
      },
    ],
  },
  {
    key: "job-deadline",
    problem: "An application deadline passes too early",
    name: "Look at jobs before their deadline",
    event_type: "job.deadline",
    timing: { amount: 3, unit: "days", direction: "before" },
    actions: [
      {
        kind: "task",
        to: "recruiter",
        title: "Are there enough candidates for {{job.title}}?",
        text: "Applications close on {{job.application_deadline}}. Move the date if you need more candidates.",
        priority: "medium",
        due_in_days: 1,
      },
    ],
  },
  {
    key: "contract-ends",
    problem: "A contract ends without an extension",
    name: "Call the client before a contract ends",
    event_type: "placement.end",
    timing: { amount: 30, unit: "days", direction: "before" },
    conditions: [{ field: "placement.status", operator: "is", value: "active" }],
    actions: [
      {
        kind: "task",
        to: "me",
        title: `Call {{job.company_name}} about extending ${CANDIDATE}`,
        text: "The placement as {{job.title}} ends on {{placement.end_date}}.",
        priority: "high",
        due_in_days: 5,
      },
    ],
  },
  {
    key: "new-hire",
    problem: "A new hire has a bad start",
    name: "Check in after the first week",
    event_type: "placement.start",
    timing: { amount: 7, unit: "days", direction: "after" },
    actions: [
      {
        kind: "task",
        to: "me",
        title: `Ask ${CANDIDATE} how the first week was`,
        text: "{{job.title}} at {{job.company_name}}, since {{placement.start_date}}. Ask the client too.",
        priority: "medium",
        due_in_days: 1,
      },
    ],
  },
  {
    key: "hired-to-team",
    problem: "The team hears late about a hire",
    name: "Tell the team about every hire",
    event_type: "submission.hired",
    actions: [
      { kind: "call", connection_id: "", operation: "", values: { message: `${FOR_JOB} is hired. {{record.link}}` } },
    ],
  },
  {
    key: "new-job-to-team",
    problem: "Recruiters learn late about a new job",
    name: "Post new jobs in a channel",
    event_type: "job.created",
    actions: [
      {
        kind: "call",
        connection_id: "",
        operation: "",
        values: { message: "New job: {{job.title}} at {{job.company_name}}, {{job.location}}. {{record.link}}" },
      },
    ],
  },
  {
    key: "hired-to-payroll",
    problem: "Data of a new hire is typed twice",
    name: "Send new hires to payroll",
    event_type: "submission.hired",
    actions: [{ kind: "webhook", connection_id: "", include: ["candidate.email", "candidate.phone"] }],
  },
  {
    key: "waiting-ticket",
    problem: "Tickets stay open too long",
    name: "Remind me of waiting tickets",
    event_type: "ticket.waiting",
    timing: { amount: 2, unit: "days", direction: "after" },
    actions: [{ kind: "notice", to: "me", title: "Ticket {{ticket.ticket_number}} waits: {{ticket.title}}" }],
  },
];
