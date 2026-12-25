import type { ReactNode } from "react";
import { Check, Clock, Hand, Minus, RotateCw, X, type LucideIcon } from "lucide-react";
import { formatDateTime } from "@/lib/format";
import { TONE_CLASSES, type Tone } from "@/lib/status";
import { cn } from "@/lib/utils";
import type { RunStatus } from "@/services/automationService";

const MARKS: Record<RunStatus | "planned", { icon: LucideIcon; tone: Tone; text: string }> = {
  done: { icon: Check, tone: "green", text: "Done" },
  failed: { icon: X, tone: "red", text: "Failed" },
  retrying: { icon: RotateCw, tone: "yellow", text: "Trying Again" },
  planned: { icon: Check, tone: "blue", text: "Would be done" },
  waiting: { icon: Clock, tone: "blue", text: "Waiting" },
  to_approve: { icon: Hand, tone: "purple", text: "Waits for Your Yes" },
  skipped: { icon: Minus, tone: "gray", text: "Not Done" },
  not_met: { icon: Minus, tone: "gray", text: "Not Met" },
};

interface StationProps {
  state: RunStatus | "planned";
  title: ReactNode;
  at?: string | null;
  children?: ReactNode;
}

/** One stop on the way, with a mark that says how it went. */
export const Station = ({ state, title, at, children }: StationProps) => {
  const { icon: Icon, tone, text } = MARKS[state];
  return (
    <li className="group flex gap-3">
      <div className="flex w-8 shrink-0 flex-col items-center">
        <span className={cn("flex size-8 items-center justify-center rounded-full border", TONE_CLASSES[tone])}>
          <Icon className="size-4" aria-hidden />
          <span className="sr-only">{text}</span>
        </span>
        <span className="mt-1 min-h-4 w-0.5 flex-1 bg-border group-last:hidden" />
      </div>
      <div className="min-w-0 flex-1 space-y-2 pb-6 pt-1 group-last:pb-0">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <p className="text-sm font-semibold text-foreground">{title}</p>
          {at && (
            <time dateTime={at} className="text-xs text-muted-foreground">
              {formatDateTime(at)}
            </time>
          )}
        </div>
        {children}
      </div>
    </li>
  );
};
