import type { Placement, Submission, Task } from "../models";

/* What is saved along with a change of status, wherever it is made: on a page or by an automation. */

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
  ...(status !== submission.status && {
    status_history: [
      ...(submission.status_history ?? []),
      { from: submission.status, to: status, by: userId, at: new Date().toISOString(), notes: notes || undefined },
    ],
  }),
});

export const withTaskStatus = (status: Task["status"]) => ({
  status,
  completed_at: status === "completed" ? new Date() : null,
});

export const withOnboardingStatus = (onboarding_status: Placement["onboarding_status"]): Partial<Placement> => ({
  onboarding_status,
  ...(onboarding_status === "completed" && { onboarding_completed_at: new Date() }),
});
