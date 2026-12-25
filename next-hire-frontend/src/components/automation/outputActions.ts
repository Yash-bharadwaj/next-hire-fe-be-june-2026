import type { OutputRow } from "@/services/automationActivityService";
import type { Output } from "@/services/automationService";

type Known = Pick<Output, "status" | "next_attempt_at"> & { run: Pick<OutputRow["run"], "is_test"> };

/** What someone can do about an output in the state it is in. The server has the last word. */
export const canRetry = ({ status, run }: Known) => !run.is_test && (status === "failed" || status === "retrying");
export const isWaiting = ({ status, run }: Known) => !run.is_test && (status === "waiting" || status === "retrying");
export const canRunNow = (output: Known) => isWaiting(output) && !!output.next_attempt_at;

/** Asked before outputs are taken out of the queue. */
export const cancelQuestion = (outputs: Output[]) => {
  const isOne = outputs.length === 1;
  return {
    title: isOne ? `Cancel output ${outputs[0].number}?` : `Cancel ${outputs.length} outputs?`,
    description: `${isOne ? "It" : "They"} will not be done, and neither will actions that need the answer. This can't be undone.`,
    confirmText: isOne ? "Cancel it" : "Cancel them",
    cancelText: isOne ? "Keep it" : "Keep them",
    variant: "destructive" as const,
  };
};
