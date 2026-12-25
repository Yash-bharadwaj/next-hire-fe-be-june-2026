import { undoButton } from "@/lib/toastWithUndo";
import { getErrorMessage } from "@/lib/errors";
import { toast } from "sonner";

const PARALLEL_REQUESTS = 5;
/** A counting message has no end of its own, so its result needs one. */
const RESULT_MS = 5000;
/** Failed items named in the message; the rest are only counted. */
const MAX_NAMED = 3;

interface BulkOptions<T> {
  /** e.g. "job", used as "3 jobs updated". */
  noun: string;
  /** e.g. "updated" or "deleted". */
  verb: string;
  /** What to call an item that couldn't be changed. */
  nameOf: (item: T) => string;
  /** How many requests run at the same time, when the usual number is too many. */
  parallel?: number;
  /** Puts back the items that were changed. Gives the message an Undo button. */
  undo?: (items: T[]) => void;
  /** Whether this item can be put back. Undo is only offered when all changed items can. */
  canUndo?: (item: T) => boolean;
}

/**
 * Runs one request per selected item, a few at a time, and reports the result
 * once instead of showing a message for every item. Returns how many worked.
 */
export async function runBulk<T>(
  items: T[],
  action: (item: T) => Promise<unknown>,
  { noun, verb, nameOf, undo, canUndo = () => true, parallel = PARALLEL_REQUESTS }: BulkOptions<T>,
): Promise<number> {
  const queue = [...items];
  const failed: { name: string; reason: string }[] = [];
  const done: T[] = [];
  const count = (n: number) => `${n} ${noun}${n === 1 ? "" : "s"}`;
  // One message that counts along and then says how it went.
  const showProgress = (id?: string | number) =>
    toast.loading(`${done.length + failed.length} of ${count(items.length)} ${verb}`, { id });
  const progress = items.length > 1 ? showProgress() : undefined;

  const worker = async () => {
    for (let item = queue.shift(); item !== undefined; item = queue.shift()) {
      try {
        await action(item);
        done.push(item);
      } catch (err) {
        failed.push({ name: nameOf(item), reason: getErrorMessage(err, "Unknown error") });
      }
      if (progress !== undefined && queue.length > 0) showProgress(progress);
    }
  };
  await Promise.all(Array.from({ length: parallel }, worker));

  // Always one message, so the part that failed can't cover the part that can be undone.
  const options = {
    id: progress,
    duration: RESULT_MS,
    ...(undo && done.length > 0 && done.every(canUndo) && undoButton(() => undo(done))),
  };
  if (failed.length === 0) {
    toast.success(`${count(done.length)} ${verb}`, options);
  } else {
    const names = failed.slice(0, MAX_NAMED).map(({ name }) => name);
    if (failed.length > MAX_NAMED) names.push(`${failed.length - MAX_NAMED} more`);
    const description = `${names.join(", ")}: ${[...new Set(failed.map(({ reason }) => reason))].join("; ")}`;
    if (done.length === 0) toast.error(`${count(failed.length)} couldn't be ${verb}`, { ...options, description });
    else toast.warning(`${count(done.length)} ${verb}, ${failed.length} couldn't be`, { ...options, description });
  }
  return done.length;
}

/** Opens the person's mail app addressed to everyone in the list, hidden from each other. */
export function emailEveryone(emails: (string | null | undefined)[]) {
  const known = [...new Set(emails.filter(Boolean))];
  if (known.length === 0) {
    toast.error("None of the selected people have an email address");
    return;
  }
  window.location.href = `mailto:?bcc=${known.map((email) => encodeURIComponent(email!)).join(",")}`;
}

/** For buttons whose feature isn't built yet: says so instead of doing nothing. */
export const showNotAvailableYet = () => toast.info("This isn't available yet");
