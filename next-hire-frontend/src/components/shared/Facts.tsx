import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

const isMissing = (value: ReactNode) => value === null || value === undefined || value === "" || value === false;

/** A small label with its value under it. Left out when there is no value. */
export const Fact = ({ label, className, children }: { label: string; className?: string; children: ReactNode }) =>
  isMissing(children) ? null : (
    <div className={cn("min-w-0", className)}>
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <div className="text-sm text-foreground [overflow-wrap:anywhere]">{children}</div>
    </div>
  );

/** Facts side by side. */
export const FactGrid = ({ columns = 3, children }: { columns?: 2 | 3; children: ReactNode }) => (
  <div className={cn("grid grid-cols-1 gap-4", columns === 2 ? "md:grid-cols-2" : "md:grid-cols-3")}>{children}</div>
);

/** An icon with a short text. Left out when there is no text. */
export const IconLine = ({
  icon: Icon,
  className,
  children,
}: {
  icon: LucideIcon;
  className?: string;
  children: ReactNode;
}) =>
  isMissing(children) ? null : (
    <div className={cn("flex min-w-0 items-center gap-2 text-sm text-foreground/80", className)}>
      <Icon aria-hidden className="h-4 w-4 shrink-0 text-muted-foreground/70" />
      <span className="min-w-0 [overflow-wrap:anywhere]">{children}</span>
    </div>
  );
