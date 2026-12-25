import { useState } from "react";
import { Pencil, Plus, Power, PowerOff, Undo2, type LucideIcon } from "lucide-react";
import { SectionCard } from "@/components/shared/SectionCard";
import { EmptyState, ErrorState } from "@/components/shared/States";
import { RowsSkeleton } from "@/components/Skeletons";
import { Button } from "@/components/ui/button";
import { useApiQuery } from "@/hooks/useApiQuery";
import { formatDateTime } from "@/lib/format";
import type { Version } from "@/services/automationService";

/** What people call the parts of an automation or template. */
const PARTS: Record<string, string> = {
  name: "the name",
  event_type: "the event",
  timing: "the time",
  match: "the conditions",
  conditions: "the conditions",
  actions: "the actions",
  title: "the title",
  content: "the content",
};

const WHAT: Record<Version<unknown>["what"], { icon: LucideIcon; text: string }> = {
  created: { icon: Plus, text: "Created" },
  changed: { icon: Pencil, text: "Changed" },
  turned_on: { icon: Power, text: "Turned on" },
  turned_off: { icon: PowerOff, text: "Turned off" },
};

const SHOWN = 5;

const describe = ({ what, parts }: Version<unknown>) =>
  [WHAT[what].text, [...new Set(parts.map((part) => PARTS[part] ?? part))].join(", ")].filter(Boolean).join(" ");

interface VersionsCardProps<Content> {
  queryKey: string[];
  load: () => Promise<Version<Content>[]>;
  /** Puts an older version in the editor. */
  onBringBack: (version: Version<Content>) => void;
}

/** Who changed what and when, with every older version to go back to. */
export const VersionsCard = <Content,>({ queryKey, load, onBringBack }: VersionsCardProps<Content>) => {
  const [showsAll, setShowsAll] = useState(false);
  const { data, loading, error, refresh } = useApiQuery({
    key: queryKey,
    load,
    failureMessage: "Couldn't load the history",
    missingShownByPage: true,
  });
  const versions = data ?? [];
  const newest = Math.max(0, ...versions.map(({ number }) => number));
  return (
    <SectionCard title="History">
      {loading ? (
        <RowsSkeleton label="Loading the history" rows={2} />
      ) : !data ? (
        <ErrorState compact message={error} onRetry={refresh} />
      ) : !versions.length ? (
        <EmptyState compact title="No changes yet" />
      ) : (
        <ol className="space-y-3">
          {(showsAll ? versions : versions.slice(0, SHOWN)).map((version) => {
            const { id, number, what, changed_by, created_at } = version;
            const Icon = WHAT[what].icon;
            const isOlder = number < newest && (what === "created" || what === "changed");
            return (
              <li key={id} className="flex items-start gap-3 text-sm">
                <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                  <p className="text-foreground">{describe(version)}</p>
                  <p className="text-xs text-muted-foreground">
                    Version {number}, {changed_by && `${changed_by}, `}
                    {formatDateTime(created_at)}
                  </p>
                </div>
                {isOlder && (
                  <Button variant="outline" size="sm" onClick={() => onBringBack(version)}>
                    <Undo2 />
                    Bring back
                  </Button>
                )}
              </li>
            );
          })}
        </ol>
      )}
      {!showsAll && versions.length > SHOWN && (
        <Button variant="link" size="sm" className="mt-2 px-0" onClick={() => setShowsAll(true)}>
          Show all {versions.length}
        </Button>
      )}
    </SectionCard>
  );
};
