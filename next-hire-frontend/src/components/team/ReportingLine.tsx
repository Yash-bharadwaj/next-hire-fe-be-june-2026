import { PersonName } from "@/components/team/PersonName";
import { levelHint, levelLabel } from "@/lib/team";
import type { Member } from "@/services/teamService";

/** From the top of the company down to one person, each with their level. */
export const ReportingLine = ({ line }: { line: Member[] }) => (
  <ol className="space-y-0">
    {line.map((person, index) => (
      <li key={person.id} className="relative flex items-center gap-3 pb-4 last:pb-0">
        {index < line.length - 1 && <span aria-hidden className="absolute bottom-0 left-4 top-7 w-px bg-border" />}
        <span
          title={levelHint(index)}
          className="relative z-10 flex h-6 w-8 shrink-0 items-center justify-center rounded-md border bg-card text-xs font-medium text-muted-foreground"
        >
          {levelLabel(index)}
        </span>
        <PersonName person={person} detail={person.job_title ?? person.role?.name} />
      </li>
    ))}
  </ol>
);
