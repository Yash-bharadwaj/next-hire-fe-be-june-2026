import { useEffect, useRef } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { IconButton } from "@/components/shared/IconButton";
import { ToneBadge } from "@/components/shared/StatusBadge";
import { UserAvatar } from "@/components/shared/UserAvatar";
import { useMovable } from "@/components/team/moving";
import { formatPeople, levelHint, levelLabel } from "@/lib/team";
import { cn } from "@/lib/utils";
import type { Member } from "@/services/teamService";

interface OrgRowProps {
  person: Member;
  depth: number;
  isOpen: boolean;
  isSelected: boolean;
  isDimmed: boolean;
  onSelect: () => void;
  onToggle: () => void;
}

const OrgRow = ({ person, depth, isOpen, isSelected, isDimmed, onSelect, onToggle }: OrgRowProps) => {
  const { ref, listeners, isMovable, isMoved, isOver } = useMovable(person);
  return (
    <div
      ref={ref}
      {...listeners}
      className={cn(
        "flex items-center gap-2 border-b py-2 pr-3 transition-colors hover:bg-surface",
        isSelected && "bg-primary/5",
        isOver && "bg-primary/10 ring-2 ring-inset ring-primary",
        isMovable && "select-none",
        (isDimmed || isMoved) && "opacity-40",
      )}
      // Deep levels stay readable on a phone.
      style={{ paddingLeft: `min(${0.5 + depth * 1.5}rem, ${20 + depth}%)` }}
    >
      {person.reports > 0 ? (
        <IconButton
          label={`${isOpen ? "Close" : "Open"} the team of ${person.name}`}
          icon={isOpen ? ChevronDown : ChevronRight}
          aria-expanded={isOpen}
          onClick={onToggle}
        />
      ) : (
        <span className="w-8 shrink-0" />
      )}
      <button
        type="button"
        onClick={onSelect}
        className={cn(
          "flex min-w-0 flex-1 items-center gap-3 rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          isMovable && "cursor-grab active:cursor-grabbing",
        )}
      >
        <UserAvatar name={person.name} src={person.profile_image_url} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{person.name}</span>
          <span className="block truncate text-xs text-muted-foreground">
            {[person.job_title ?? person.role?.name, person.department?.name].filter(Boolean).join(" · ")}
          </span>
        </span>
        {person.reports > 0 && (
          <span className="hidden shrink-0 text-xs text-muted-foreground sm:inline">
            {formatPeople(person.team_size)}
          </span>
        )}
        <ToneBadge tone="gray" title={levelHint(person.level ?? 0)}>
          {levelLabel(person.level)}
        </ToneBadge>
      </button>
    </div>
  );
};

interface OrgListProps {
  people: Member[];
  tops: Member[];
  open: ReadonlySet<string>;
  selectedId: string | null;
  /** Someone to bring into view. Another object each time it is asked for. */
  focus: { id: string | null };
  isDimmed: (person: Member) => boolean;
  onSelect: (id: string) => void;
  onToggle: (id: string) => void;
}

/** The same org hierarchy as an indented list, which suits small screens and screen readers. */
export const OrgList = ({ people, tops, open, selectedId, focus, isDimmed, onSelect, onToggle }: OrgListProps) => {
  const focused = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (focus.id) focused.current?.firstElementChild?.scrollIntoView({ block: "center" });
  }, [focus]);

  const renderPerson = (person: Member, depth: number) => {
    const team = people.filter(({ manager }) => manager?.id === person.id);
    const isOpen = open.has(person.id);
    return (
      <li key={person.id} ref={focus.id === person.id ? focused : undefined}>
        <OrgRow
          person={person}
          depth={depth}
          isOpen={isOpen}
          isSelected={selectedId === person.id}
          isDimmed={isDimmed(person)}
          onSelect={() => onSelect(person.id)}
          onToggle={() => onToggle(person.id)}
        />
        {isOpen && team.length > 0 && <ul>{team.map((one) => renderPerson(one, depth + 1))}</ul>}
      </li>
    );
  };
  return <ul>{tops.map((person) => renderPerson(person, 0))}</ul>;
};
