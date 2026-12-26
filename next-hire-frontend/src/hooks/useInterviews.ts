import { useAction } from "@/hooks/useAction";
import { useApiQuery } from "@/hooks/useApiQuery";
import {
  interviewService,
  type CreateInterviewRequest,
  type Interview,
  type UpdateInterviewRequest,
} from "@/services/interviewService";
import { useAccess } from "@/hooks/useAccess";
import { useConfirm } from "@/hooks/use-confirm";
import { getErrorMessage, getErrorStatus } from "@/lib/errors";
import { toast } from "sonner";

export const useInterviewDetail = (interviewId: string | undefined) => {
  const { data: interview, ...query } = useApiQuery({
    key: ["interview", interviewId],
    load: async () => (await interviewService.getInterview(interviewId!)).data.interview,
    enabled: !!interviewId,
    failureMessage: "Couldn't load interview",
  });
  return { interview, ...query };
};

export const useInterviewManagement = () => {
  const { busy, run, runAndConfirm } = useAction();
  const confirm = useConfirm();

  const createInterview = async (data: CreateInterviewRequest) => {
    const failure = "Couldn't create interview";
    const first = await run(
      () =>
        interviewService.createInterview(data).catch((error) => {
          if (getErrorStatus(error) !== 409) throw error;
          return { taken: getErrorMessage(error, "This submission already has an interview.") };
        }),
      { failure },
    );
    if (!first) return null;
    if (!("taken" in first)) {
      toast.success(first.message || "Interview scheduled");
      return first.data.interview;
    }
    const agreed = await confirm({
      title: "Move the planned interview?",
      description: `${first.taken} The candidate gets an email with the new time.`,
      confirmText: "Move Interview",
      cancelText: "Keep as It Is",
    });
    if (!agreed) return null;
    const moved = await run(() => interviewService.createInterview({ ...data, replace: true }), {
      success: (result) => result.message || "Interview moved",
      failure,
    });
    return moved?.data.interview ?? null;
  };

  const updateInterview = (interviewId: string, data: UpdateInterviewRequest) =>
    run(async () => (await interviewService.updateInterview(interviewId, data)).data.interview, {
      success: "Interview updated",
      failure: "Couldn't update interview",
    });

  const deleteInterview = (interviewId: string) =>
    runAndConfirm(() => interviewService.deleteInterview(interviewId), {
      success: "Interview deleted",
      failure: "Couldn't delete interview",
    });

  const sendReminder = async (interviewId: string) => {
    const response = await run(() => interviewService.sendReminder(interviewId), {
      success: (result) => result.message || "Reminder sent",
      failure: "Couldn't send reminder",
    });
    return response !== null;
  };

  const addToCalendar = (interview: Interview) =>
    runAndConfirm(() => interviewService.addToCalendar(interview), {
      success: "Calendar file downloaded. Open it to add the interview.",
      failure: "Couldn't create the calendar file",
    });

  const completeInterview = (interviewId: string) => updateInterview(interviewId, { status: "completed" });

  const cancelInterview = (interviewId: string) => updateInterview(interviewId, { status: "cancelled" });

  return {
    loading: busy,
    createInterview,
    updateInterview,
    deleteInterview,
    completeInterview,
    cancelInterview,
    sendReminder,
    addToCalendar,
  };
};

export const useInterviewStats = () => {
  const { may } = useAccess();
  const { data: stats, ...query } = useApiQuery({
    key: ["interviews", "stats"],
    load: async () => (await interviewService.getInterviewStats()).data,
    enabled: may("interview.list"),
    failureMessage: "Couldn't fetch interview statistics",
    missingShownByPage: true,
  });
  return { stats, ...query };
};
