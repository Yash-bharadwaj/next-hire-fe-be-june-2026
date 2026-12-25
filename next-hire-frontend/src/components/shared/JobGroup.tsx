import type { ReactNode } from "react";
import { Briefcase, ChevronRight } from "lucide-react";
import { ToneBadge } from "@/components/shared/StatusBadge";
import { Badge } from "@/components/ui/badge";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { getStatus, type StatusKind } from "@/lib/status";

/** Puts records under the key that `getKey` gives, in the order they came. */
export const groupBy = <T,>(records: T[], getKey: (record: T) => string): [string, T[]][] => {
  const groups = new Map<string, T[]>();
  for (const record of records) {
    const key = getKey(record);
    groups.set(key, [...(groups.get(key) ?? []), record]);
  }
  return [...groups];
};

/** So many jobs in a list are open from the start. */
export const OPEN_UP_TO = 3;

/** How many records have each status. */
export const countStatuses = (records: { status: string }[]) =>
  Object.fromEntries(groupBy(records, ({ status }) => status).map(([status, group]) => [status, group.length]));

export const GroupArrow = ({ className = "h-4 w-4" }: { className?: string }) => (
  <ChevronRight
    aria-hidden
    className={`${className} shrink-0 text-muted-foreground transition-transform group-data-[state=open]:rotate-90`}
  />
);

interface JobGroupProps {
  job?: { title?: string; company_name?: string };
  kind: StatusKind;
  /** For the whole job, also when this page of the list holds only some of its records. */
  statusCounts: Record<string, number>;
  /** How many records of this job are on this page. */
  shown: number;
  /** Open from the start, for a list with only a few jobs. */
  isOpen?: boolean;
  /** What matters most about its records, under its name. */
  note?: string;
  onShowOnlyJob?: () => void;
  /** Menu at the end of the row. */
  menu?: ReactNode;
  children: ReactNode;
}

/** One job in a list of submissions or interviews. Opens to show its records. */
export const JobGroup = ({
  job,
  kind,
  statusCounts,
  shown,
  isOpen,
  note,
  onShowOnlyJob,
  menu,
  children,
}: JobGroupProps) => {
  const total = Object.values(statusCounts).reduce((sum, count) => sum + count, 0);
  return (
    <Collapsible defaultOpen={isOpen} className="overflow-hidden rounded-lg border">
      <div className="flex items-center transition-colors hover:bg-surface">
        <CollapsibleTrigger className="group flex flex-1 flex-wrap items-center justify-between gap-3 p-4 text-left">
          <div className="flex min-w-0 items-center gap-3">
            <GroupArrow />
            <Briefcase className="size-5 shrink-0 text-blue-600" />
            <div className="min-w-0">
              <h3 className="font-semibold text-foreground">{job?.title ?? "Unknown Job"}</h3>
              <p className="text-sm text-muted-foreground">{[job?.company_name, note].filter(Boolean).join(" · ")}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {Object.entries(statusCounts).map(([status, count]) => {
              const { label, tone } = getStatus(kind, status);
              return (
                <ToneBadge key={status} tone={tone}>
                  {label}: {count}
                </ToneBadge>
              );
            })}
            <Badge variant="secondary">Total: {total}</Badge>
          </div>
        </CollapsibleTrigger>
        {menu && <div className="pr-4">{menu}</div>}
      </div>
      <CollapsibleContent className="border-t bg-surface">
        {shown < total && (
          <p className="px-4 py-2 pl-10 text-xs text-muted-foreground">
            {shown} of {total} are on this page.{" "}
            {onShowOnlyJob && (
              <button className="text-blue-600 hover:underline" onClick={onShowOnlyJob}>
                Show only this job
              </button>
            )}
          </p>
        )}
        {children}
      </CollapsibleContent>
    </Collapsible>
  );
};
