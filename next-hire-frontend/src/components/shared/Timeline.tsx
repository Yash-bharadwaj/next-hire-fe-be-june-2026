import type { LucideIcon } from "lucide-react";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

const TONES = {
  green: "from-green-500 to-green-600",
  blue: "from-blue-500 to-blue-600",
  purple: "from-purple-500 to-purple-600",
  yellow: "from-yellow-500 to-orange-500",
  orange: "from-orange-400 to-orange-500",
  red: "from-red-400 to-red-500",
  gray: "from-gray-400 to-gray-500",
};

export interface TimelineEvent {
  label: string;
  detail: string;
  at: string;
  tone: keyof typeof TONES;
  icon: LucideIcon;
}

/** The start of a note, short enough for one entry of a timeline. */
export const shorten = (text: string) => (text.length > 100 ? `${text.slice(0, 100)}…` : text);

/** What happened, oldest first. */
export const Timeline = ({ events }: { events: TimelineEvent[] }) => {
  const inOrder = [...events].sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
  return (
    <ol>
      {inOrder.map(({ label, detail, at, tone, icon: Icon }, index) => (
        <li key={`${label}-${at}-${index}`} className="group flex gap-4">
          <div className="flex w-10 shrink-0 flex-col items-center">
            <span
              className={cn(
                "flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-br text-white shadow-md",
                TONES[tone],
              )}
            >
              <Icon className="size-4" />
            </span>
            <span className="mt-1 min-h-8 w-0.5 flex-1 bg-border group-last:hidden" />
          </div>
          <div className="min-w-0 flex-1 pb-6 group-last:pb-0">
            <div className="rounded-xl border border-border bg-card p-4 shadow-sm">
              <div className="mb-1 flex flex-wrap items-start justify-between gap-2">
                <p className="text-sm font-semibold text-foreground">{label}</p>
                <time dateTime={at} className="text-xs text-muted-foreground">
                  {formatDateTime(at)}
                </time>
              </div>
              <p className="text-sm text-muted-foreground">{detail}</p>
            </div>
          </div>
        </li>
      ))}
    </ol>
  );
};
