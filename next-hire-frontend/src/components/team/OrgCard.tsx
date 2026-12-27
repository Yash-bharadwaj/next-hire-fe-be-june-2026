import { ChevronDown, ChevronUp, Users } from "lucide-react";
import { UserAvatar } from "@/components/shared/UserAvatar";
import { useMovable } from "@/components/team/moving";
import { TONE_DOTS, type Tone } from "@/lib/status";
import { formatPeople, levelHint, levelLabel } from "@/lib/team";
import { cn } from "@/lib/utils";
import type { Member } from "@/services/teamService";

const DEPARTMENT_TONES: Tone[] = ["blue", "purple", "orange", "emerald", "indigo", "yellow", "red"];

/** The same colour for a department on every card. */
export const departmentTone = (id: string | undefined, departmentIds: string[]): Tone =>
  id ? DEPARTMENT_TONES[Math.max(0, departmentIds.indexOf(id)) % DEPARTMENT_TONES.length] : "gray";

export type OrgCardProps = {
  person: Member;
  tone: Tone;
  isSelected?: boolean;
  /** Not what somebody searches or filters for. */
  isDimmed?: boolean;
  isOpen?: boolean;
  onSelect: () => void;
  /** Left out for someone without a team. */
  onToggle?: () => void;
  className?: string;
};

/** One person in the org hierarchy. */
export const OrgCard = ({
  person,
  tone,
  isSelected,
  isDimmed,
  isOpen,
  onSelect,
  onToggle,
  className,
}: OrgCardProps) => {
  const { ref, listeners, isMovable, isMoved, isTarget, isOver } = useMovable(person);
  const ToggleIcon = isOpen ? ChevronUp : ChevronDown;

  return (
    <div
      ref={ref}
      {...listeners}
      className={cn(
        "relative h-[92px] w-[236px] select-none transition-opacity",
        // The canvas moves when its background is dragged, not when a card is.
        isMovable && "nopan",
        (isDimmed || isMoved) && "opacity-35",
        className,
      )}
    >
      <button
        type="button"
        onClick={onSelect}
        aria-pressed={isSelected}
        aria-label={`${person.name}, ${person.job_title ?? "no job title"}, level ${person.level}`}
        className={cn(
          "flex h-full w-full flex-col justify-between overflow-hidden rounded-xl border bg-card p-3 text-left shadow-sm transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          person.status === "invited" && "border-dashed",
          isMovable && "cursor-grab active:cursor-grabbing",
          isSelected && "border-primary ring-2 ring-primary/30",
          isTarget && "border-primary/50",
          isOver && "border-primary bg-primary/5 ring-2 ring-primary",
        )}
      >
        <span className="flex w-full min-w-0 items-center gap-2.5">
          <UserAvatar name={person.name} src={person.profile_image_url} className="h-9 w-9" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold leading-5 text-foreground">{person.name}</span>
            <span className="block truncate text-xs text-muted-foreground">
              {person.job_title ?? person.role?.name ?? "No job title"}
            </span>
          </span>
          <span
            title={levelHint(person.level ?? 0)}
            className="shrink-0 self-start rounded-md bg-muted px-1.5 py-0.5 text-[11px] font-medium leading-4 text-muted-foreground"
          >
            {levelLabel(person.level)}
          </span>
        </span>
        <span className="flex w-full min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
          <span aria-hidden className={cn("size-2 shrink-0 rounded-full", TONE_DOTS[tone])} />
          <span className="truncate">{person.department?.name ?? "No department"}</span>
          {person.status === "invited" && <span className="ml-auto shrink-0 text-yellow-700">Invited</span>}
        </span>
      </button>
      {onToggle && (
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={isOpen}
          aria-label={`${isOpen ? "Close" : "Open"} the team of ${person.name}`}
          title={`${formatPeople(person.reports)} directly, ${person.team_size} in all`}
          className="absolute -bottom-3 left-1/2 z-10 flex h-6 -translate-x-1/2 items-center gap-1 rounded-full border bg-card px-2 text-xs font-medium tabular-nums text-foreground/80 shadow-sm transition-colors hover:border-primary hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Users aria-hidden className="size-3" />
          {isOpen ? person.reports : person.team_size}
          <ToggleIcon aria-hidden className="size-3" />
        </button>
      )}
    </div>
  );
};
