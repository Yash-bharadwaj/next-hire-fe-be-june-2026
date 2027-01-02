import type { Placement, Submission, Task } from "../models";

/* What is saved along with a change of status, wherever it is made: on a page or by an automation. */

const historyWith = (submission: Submission, status: Submission["status"], userId: string, notes?: string) => [
  ...(submission.status_history ?? []),
  { from: submission.status, to: status, by: userId, at: new Date().toISOString(), notes: notes || undefined },
];

export const withSubmissionStatus = (
  submission: Submission,
  status: Submission["status"],
  userId: string,
  notes?: string,
): Partial<Submission> => ({
  status,
  reviewed_at: new Date(),
  reviewed_by: userId,
  ...(notes && { notes }),
  ...(status !== submission.status && { status_history: historyWith(submission, status, userId, notes) }),
});

/** Nobody of the team decided this, so nobody reviewed it. */
export const withWithdrawal = (
  submission: Submission,
  userId: string,
  who: "candidate" | "vendor",
): Partial<Submission> => ({
  status: "withdrawn",
  status_history: historyWith(submission, "withdrawn", userId, `Withdrawn by the ${who}`),
});

export const withTaskStatus = (status: Task["status"]) => ({
  status,
  completed_at: status === "completed" ? new Date() : null,
});

/** Only one that was ended early has a reason and a day for it. */
export const withPlacementStatus = (status: Placement["status"], reason?: string) => ({
  status,
  termination_reason: status === "terminated" ? reason : null,
  termination_date: status === "terminated" ? new Date() : null,
});

export const withOnboardingStatus = (onboarding_status: Placement["onboarding_status"]) => ({
  onboarding_status,
  onboarding_completed_at: onboarding_status === "completed" ? new Date() : null,
});
