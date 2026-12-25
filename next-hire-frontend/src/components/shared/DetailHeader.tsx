import type { ComponentProps, ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { PageHeader } from "@/components/shared/PageHeader";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

interface Fact {
  icon: LucideIcon;
  /** What the value is. Read out by screen readers and shown on hover. */
  label: string;
  /** A fact without a value is left out. */
  value: ReactNode;
}

interface Figure {
  label: string;
  value: ReactNode;
}

interface DetailHeaderProps extends ComponentProps<typeof PageHeader> {
  /** The ID people use for this record, such as "JOB-123". */
  recordId?: ReactNode;
  /** Short facts under the title: place, pay, dates. */
  facts?: Fact[];
  /** Numbers that matter for this record. One that isn't known is left out. */
  figures?: Figure[];
  /** Keeps the place of the figures until they are known. */
  figuresLoading?: boolean;
}

const isKnown = ({ value }: { value: ReactNode }) => ![null, undefined, "", "—"].includes(value as string);

/** The top of every page about one record: a job, a candidate, a placement... */
export const DetailHeader = ({
  recordId,
  facts = [],
  figures = [],
  figuresLoading = false,
  description,
  ...header
}: DetailHeaderProps) => {
  const known = facts.filter(isKnown);
  const knownFigures = figuresLoading ? figures : figures.filter(isKnown);
  return (
    <Card className="space-y-4 p-5">
      <PageHeader
        {...header}
        description={
          <span className="flex flex-wrap items-center gap-x-2">
            {recordId && <span className="font-mono text-xs text-muted-foreground">{recordId}</span>}
            {description}
          </span>
        }
      />
      {known.length > 0 && (
        <ul className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-foreground/80">
          {known.map(({ icon: Icon, label, value }) => (
            <li key={label} title={label} className="flex items-center gap-1.5">
              <Icon aria-hidden className="h-4 w-4 text-muted-foreground/70" />
              <span className="sr-only">{label}:</span>
              {value}
            </li>
          ))}
        </ul>
      )}
      {knownFigures.length > 0 && (
        <dl className="grid grid-cols-2 gap-x-6 gap-y-3 border-t pt-4 sm:grid-cols-[repeat(auto-fit,minmax(6.5rem,1fr))]">
          {knownFigures.map(({ label, value }) => (
            <div key={label} className="flex min-w-0 flex-col-reverse">
              <dt className="truncate text-xs text-muted-foreground">{label}</dt>
              <dd className="truncate font-roboto-slab text-lg font-bold text-foreground">
                {figuresLoading ? <Skeleton className="my-1.5 h-4 w-10" /> : value}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </Card>
  );
};
