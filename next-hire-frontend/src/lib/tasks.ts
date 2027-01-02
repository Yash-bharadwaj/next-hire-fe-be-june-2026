import { Briefcase, Building2, FileText, ListTodo, Video, type LucideIcon } from "lucide-react";
import { formatDateTime, formatDay, formatPersonName, parseDay, startOfToday } from "@/lib/format";
import { statusOptions, PRIORITY_OPTIONS } from "@/lib/status";
import type { FormField } from "@/lib/valueForm";
import type { Task, TeamMember } from "@/services/recruiterService";

// A task is due on a day. Only the one of an interview is due at a moment: when the interview takes place.

/** "Jun 12, 2024", with the time for an interview. */
export const formatDue = ({ due_date, interview_id }: Task) =>
  interview_id ? formatDateTime(due_date) : formatDay(due_date);

const isOpen = ({ status }: Task) => status === "not_started" || status === "in_progress";

/** Not a status of its own: open, and the day or the moment is over. */
export const isOverdue = (task: Task) => {
  if (!task.due_date || !isOpen(task)) return false;
  return task.interview_id ? new Date(task.due_date) < new Date() : parseDay(task.due_date)! < startOfToday();
};

/** The record that a task is about, and where it opens. */
export const taskContext = (task: Task): { label: string; icon: LucideIcon; path?: string } => {
  if (task.interview_id) return { label: "Interview", icon: Video, path: `/dashboard/interviews/${task.interview_id}` };
  if (task.job) return { label: task.job.title, icon: Briefcase, path: `/dashboard/jobs/${task.job_id}` };
  if (task.submission_id)
    return { label: "Submission", icon: FileText, path: `/dashboard/submissions/${task.submission_id}` };
  if (task.businessPartner)
    return {
      label: task.businessPartner.name,
      icon: Building2,
      path: `/dashboard/business-partners/${task.business_partner_id}`,
    };
  return { label: "General", icon: ListTodo };
};

/** What can be filled in on a new task, or changed on one that is there. */
export const taskFields = (team: TeamMember[], task?: Task): FormField[] => [
  { name: "title", label: "Title", required: true },
  {
    name: "assigned_to",
    label: "Assign To",
    type: "search",
    required: !!task,
    placeholder: "Me",
    options: team.map((member) => ({ value: member.id, label: formatPersonName(member) ?? "Unnamed" })),
  },
  // The one of an interview moves with the interview.
  ...(task?.interview_id ? [] : [{ name: "due_date", label: "Due Date", type: "date" as const }]),
  { name: "planned_completion_date", label: "Planned Completion Date", type: "date" },
  {
    name: "priority",
    label: "Priority",
    type: "select",
    usual: "medium",
    required: true,
    options: PRIORITY_OPTIONS,
  },
  ...(task
    ? [{ name: "status", label: "Status", type: "select" as const, required: true, options: statusOptions("task") }]
    : []),
  { name: "description", label: "Comments", type: "multiline", rows: 3 },
];
