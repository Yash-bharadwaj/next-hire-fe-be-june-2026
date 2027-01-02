import { useConfirm } from "@/hooks/use-confirm";
import { getErrorMessage, getErrorStatus } from "@/lib/errors";
import { recruiterService, type UpdateSubmissionStatusRequest } from "@/services/recruiterService";

/** "cancelled" is moved too, and the planned interview went with it, so it can't be undone. */
type Outcome = "moved" | "cancelled" | "kept";

/** Moves an application to another status. When that ends a planned interview, it asks first. */
export const useMoveSubmission = () => {
  const confirm = useConfirm();

  return async (submissionId: string, data: UpdateSubmissionStatusRequest): Promise<Outcome> => {
    try {
      await recruiterService.updateSubmissionStatus(submissionId, data);
      return "moved";
    } catch (error) {
      if (getErrorStatus(error) !== 409) throw error;
      const isAgreed = await confirm({
        title: "Cancel the planned interview?",
        description: `${getErrorMessage(error, "An interview is planned.")} The candidate and the interviewer will be told that it is cancelled.`,
        confirmText: data.status === "withdrawn" ? "Withdraw and Cancel" : "Reject and Cancel",
        cancelText: "Keep as It Is",
      });
      if (!isAgreed) return "kept";
      await recruiterService.updateSubmissionStatus(submissionId, { ...data, cancel_interview: true });
      return "cancelled";
    }
  };
};
