import type { OutputRow } from "@/services/automationActivityService";
import type { Output } from "@/services/automationService";

type Known = Pick<Output, "status" | "next_attempt_at"> & { run: Pick<OutputRow["run"], "is_test"> };

/** What someone can do about an output in the state it is in. The server has the last word. */
export const canRetry = ({ status, run }: Known) => !run.is_test && (status === "failed" || status === "retrying");
export const isWaiting = ({ status, run }: Known) => !run.is_test && (status === "waiting" || status === "retrying");
export const canRunNow = (output: Known) => isWaiting(output) && !!output.next_attempt_at;
