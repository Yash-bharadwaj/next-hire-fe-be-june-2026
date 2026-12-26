import { forwardRef, type ReactNode } from "react";
import { Lock } from "lucide-react";
import { Badge, type BadgeProps } from "@/components/ui/badge";
import { getStatus, scoreTone, TONE_CLASSES, type StatusKind, type Tone } from "@/lib/status";
import { cn } from "@/lib/utils";

interface ToneBadgeProps extends Omit<BadgeProps, "variant"> {
  tone: Tone;
}

/** A small coloured chip for anything that isn't a status, such as a category or score. */
export const ToneBadge = forwardRef<HTMLDivElement, ToneBadgeProps>(({ tone, className, ...props }, ref) => (
  <Badge ref={ref} variant="outline" className={cn(TONE_CLASSES[tone], className)} {...props} />
));
ToneBadge.displayName = "ToneBadge";

interface StatusBadgeProps extends Omit<ToneBadgeProps, "tone"> {
  kind: StatusKind;
  value?: string | null;
  /** Replaces the status's own text, for example to add a date. */
  children?: ReactNode;
}

/** The chip for any status. Text and colour come from lib/status. */
export const StatusBadge = forwardRef<HTMLDivElement, StatusBadgeProps>(({ kind, value, children, ...props }, ref) => {
  const { label, tone } = getStatus(kind, value);
  return (
    <ToneBadge ref={ref} tone={tone} {...props}>
      {children ?? label}
    </ToneBadge>
  );
});
StatusBadge.displayName = "StatusBadge";

/** Says why colleagues don't find this job. */
export const ConfidentialBadge = () => (
  <ToneBadge tone="purple" title="Only the people on this job and administrators can see it">
    <Lock className="mr-1 size-3" aria-hidden />
    Confidential
  </ToneBadge>
);

interface ScoreBadgeProps extends Omit<ToneBadgeProps, "tone"> {
  score: number;
  /** What follows the number, for example " match". */
  suffix?: string;
}

/** A match or AI score out of 100. */
export const ScoreBadge = ({ score, suffix = "", children, ...props }: ScoreBadgeProps) => (
  <ToneBadge tone={scoreTone(score)} {...props}>
    {children}
    {Math.round(score)}%{suffix}
  </ToneBadge>
);
