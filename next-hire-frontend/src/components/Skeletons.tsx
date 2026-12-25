import type { ReactNode } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

const times = (count: number) => Array.from({ length: count }, (_, index) => index);

interface LoadingRegionProps {
  /** Read out by screen readers; not visible. */
  label: string;
  className?: string;
  children: ReactNode;
}

const LoadingRegion = ({ label, className, children }: LoadingRegionProps) => (
  <div role="status" aria-busy="true" className={cn("animate-appear-late", className)}>
    {children}
    {/* Last, or the spacing between children would add a gap above the first one. */}
    <span className="sr-only">{label}</span>
  </div>
);

/** A number or word in a line of text. Until it is known there is a placeholder, never a zero. */
export const Loaded = ({ when, className, children }: { when: boolean; className?: string; children: ReactNode }) =>
  when ? <>{children}</> : <Skeleton className={cn("inline-block h-[0.9em] w-16 align-middle", className)} />;

interface SkeletonProps {
  label?: string;
  className?: string;
}

/** A few lines of content, for a panel or a small list. */
export const RowsSkeleton = ({ label = "Loading", rows = 3, className }: SkeletonProps & { rows?: number }) => (
  <LoadingRegion label={label} className={cn("space-y-3 py-2", className)}>
    {times(rows).map((row) => (
      <div key={row} className="flex items-center gap-3">
        <Skeleton className="h-8 w-8 shrink-0 rounded-full" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-3 w-2/3" />
          <Skeleton className="h-3 w-1/3" />
        </div>
      </div>
    ))}
  </LoadingRegion>
);

/** Rows with a name, some facts, tags and a button, such as open jobs. */
export const JobRowsSkeleton = ({ label = "Loading jobs", rows = 4, className }: SkeletonProps & { rows?: number }) => (
  <LoadingRegion label={label} className={cn("divide-y divide-border", className)}>
    {times(rows).map((row) => (
      <div key={row} className="flex flex-col gap-3 py-3 first:pt-0 sm:flex-row sm:items-center">
        <div className="flex-1 space-y-3">
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-3 w-3/4" />
          <div className="flex gap-2">
            {times(3).map((tag) => (
              <Skeleton key={tag} className="h-5 w-16 rounded-full" />
            ))}
          </div>
        </div>
        <Skeleton className="h-9 w-36 shrink-0" />
      </div>
    ))}
  </LoadingRegion>
);

/** Only the rows of a data table, for when its toolbar is there already. */
export const TableRowsSkeleton = ({ label = "Loading", rows = 8, className }: SkeletonProps & { rows?: number }) => (
  <LoadingRegion label={label} className={cn("divide-y divide-border", className)}>
    {times(rows).map((row) => (
      <div key={row} className="flex h-11 items-center gap-6 px-4">
        <Skeleton className="size-4 shrink-0" />
        <Skeleton className="h-3.5 flex-1" />
        <Skeleton className="h-3.5 flex-[2]" />
        <Skeleton className="h-5 w-16 shrink-0 rounded-full" />
        <Skeleton className="hidden h-3.5 flex-1 md:block" />
        <Skeleton className="hidden h-3.5 flex-1 md:block" />
        <Skeleton className="hidden h-3.5 flex-1 lg:block" />
      </div>
    ))}
  </LoadingRegion>
);

/** The toolbar, header and rows of a data table. */
export const TableSkeleton = ({ label, rows, className }: SkeletonProps & { rows?: number }) => (
  <div className={className}>
    {/* The sizes of DataGridToolbar and the title row, so the rows start where the real ones do. */}
    <div className="flex min-h-14 flex-wrap items-center gap-2 border-b border-border px-3 py-2">
      <Skeleton className="h-9 w-full animate-appear-late sm:w-72" />
      <Skeleton className="ml-auto h-9 w-32 animate-appear-late" />
    </div>
    <div className="h-9 bg-surface" />
    <TableRowsSkeleton label={label} rows={rows} />
  </div>
);

/** A list of cards, such as jobs or tickets. */
export const CardListSkeleton = ({ label = "Loading", cards = 4, className }: SkeletonProps & { cards?: number }) => (
  <LoadingRegion label={label} className={cn("space-y-4", className)}>
    {times(cards).map((card) => (
      <Card key={card}>
        <CardContent className="space-y-3 p-6">
          <div className="flex items-start justify-between gap-4">
            <Skeleton className="h-5 w-1/2" />
            <Skeleton className="h-5 w-20 rounded-full" />
          </div>
          <Skeleton className="h-4 w-1/3" />
          <Skeleton className="h-4 w-5/6" />
        </CardContent>
      </Card>
    ))}
  </LoadingRegion>
);

const HeaderSkeleton = () => (
  <div className="flex flex-wrap items-center justify-between gap-3">
    <div className="space-y-2">
      <Skeleton className="h-7 w-56" />
      <Skeleton className="h-4 w-72 max-w-full" />
    </div>
    <div className="flex gap-2">
      <Skeleton className="size-9" />
      <Skeleton className="h-9 w-32" />
    </div>
  </div>
);

const TabsSkeleton = () => (
  <div className="flex gap-2 overflow-hidden rounded-lg border border-border bg-white p-1">
    {times(5).map((tab) => (
      <Skeleton key={tab} className="h-8 w-24 shrink-0" />
    ))}
  </div>
);

const SectionSkeleton = ({ lines }: { lines: number }) => (
  <Card className="space-y-4 p-6">
    <Skeleton className="h-5 w-40" />
    {times(lines).map((line) => (
      <div key={line} className="flex items-center gap-3">
        <Skeleton className="size-4 shrink-0" />
        <Skeleton className={cn("h-3.5", line % 2 ? "w-1/3" : "w-1/2")} />
      </div>
    ))}
  </Card>
);

/** A single record: its header with facts and figures, its tabs and the first cards. */
export const DetailSkeleton = ({ label = "Loading", className }: SkeletonProps) => (
  <LoadingRegion label={label} className={cn("space-y-4", className)}>
    <Card className="space-y-4 p-5">
      <HeaderSkeleton />
      <div className="flex flex-wrap gap-5">
        {times(3).map((fact) => (
          <Skeleton key={fact} className="h-4 w-28" />
        ))}
      </div>
    </Card>
    <TabsSkeleton />
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <SectionSkeleton lines={5} />
      <SectionSkeleton lines={5} />
    </div>
    <SectionSkeleton lines={3} />
  </LoadingRegion>
);

/** A page that is mostly a form, such as a profile. */
export const FormSkeleton = ({ label = "Loading", className }: SkeletonProps) => (
  <LoadingRegion label={label} className={cn("space-y-4", className)}>
    <HeaderSkeleton />
    <TabsSkeleton />
    <Card className="grid grid-cols-1 gap-6 p-6 md:grid-cols-2">
      {times(8).map((field) => (
        <div key={field} className="space-y-2">
          <Skeleton className="h-3.5 w-24" />
          <Skeleton className="h-9 w-full" />
        </div>
      ))}
    </Card>
  </LoadingRegion>
);

/** Any page whose code is still downloading: header, summary cards, table. */
export const PageSkeleton = ({ label = "Loading page", className }: SkeletonProps) => (
  <LoadingRegion label={label} className={cn("space-y-4", className)}>
    <HeaderSkeleton />
    <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
      {times(4).map((card) => (
        <Skeleton key={card} className="h-14 rounded-lg" />
      ))}
    </div>
    <Card>
      <TableSkeleton label={label} />
    </Card>
  </LoadingRegion>
);
