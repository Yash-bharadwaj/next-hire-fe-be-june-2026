import type { Submission } from "@/services/submissionService";

/** The columns of a job's sourcing funnel, in hiring order. */
export const FUNNEL_STAGES = [
  { id: "new_candidate", title: "Pipeline", color: "bg-surface", border: "border-input" },
  { id: "initial_scanning", title: "Initial Scanning", color: "bg-blue-50", border: "border-blue-300" },
  { id: "first_round", title: "First Round", color: "bg-purple-50", border: "border-purple-300" },
  { id: "technical_round", title: "Technical Manager Round", color: "bg-yellow-50", border: "border-yellow-300" },
  { id: "final_round", title: "Final Round", color: "bg-orange-50", border: "border-orange-300" },
  { id: "offered", title: "Offered", color: "bg-emerald-50", border: "border-emerald-300" },
  { id: "hired", title: "Hired", color: "bg-green-50", border: "border-green-400" },
  { id: "rejected", title: "Rejected", color: "bg-red-50", border: "border-red-300" },
  { id: "withdrawn", title: "Withdrawn", color: "bg-surface", border: "border-gray-300" },
];

// Older submissions still carry the statuses used before these stages existed.
const STAGE_BY_OLD_STATUS: Record<string, string> = {
  sourcing: "new_candidate",
  submitted: "first_round",
  under_review: "initial_scanning",
  shortlisted: "first_round",
  interview_scheduled: "first_round",
  interviewed: "final_round",
};

export const getFunnelStage = (status: string): string => {
  if (FUNNEL_STAGES.some((stage) => stage.id === status)) return status;
  return STAGE_BY_OLD_STATUS[status] ?? "new_candidate";
};

export const getSubmissionsInStage = (submissions: Submission[], stageId: string) =>
  submissions.filter((submission) => getFunnelStage(submission.status) === stageId);
