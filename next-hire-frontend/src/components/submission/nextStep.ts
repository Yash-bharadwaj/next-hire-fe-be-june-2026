import { getStatusLabel } from "@/lib/status";
import type { Submission } from "@/services/submissionService";

const NEXT_STEPS: Record<string, string> = {
  sourcing: "The recruiter is looking at the profile.",
  new_candidate: "The recruiter is looking at the profile.",
  submitted: "The recruiter reviews the application.",
  under_review: "The recruiter decides who to shortlist.",
  shortlisted: "An interview invitation.",
  interview_scheduled: "The interview.",
  interviewed: "Feedback from the interview.",
  offered: "Answer the offer. The recruiter is waiting for it.",
};

const CLOSED = ["hired", "rejected"];

/** What happens next with an application, for the candidate or vendor. Null when it is closed. */
export const getNextStep = ({ status }: Pick<Submission, "status">): string | null =>
  CLOSED.includes(status) ? null : (NEXT_STEPS[status] ?? `The result of the ${getStatusLabel("submission", status)}.`);
