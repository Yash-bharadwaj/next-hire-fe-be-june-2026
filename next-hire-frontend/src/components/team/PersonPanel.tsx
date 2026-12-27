import { Link } from "react-router-dom";
import { Building2, Crown, Pencil, UserRound } from "lucide-react";
import { ActionsMenuTrigger } from "@/components/ActionsMenuTrigger";
import { IconLine } from "@/components/shared/Facts";
import { ContactLines } from "@/components/shared/PersonFacts";
import { StatusBadge, ToneBadge } from "@/components/shared/StatusBadge";
import { UserAvatar } from "@/components/shared/UserAvatar";
import { ReportingLine } from "@/components/team/ReportingLine";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { PopUpBody, PopUpHeading } from "@/components/ui/pop-up";
import { formatPeople, levelHint, levelLabel, lineTo, managerOptions, teamUrls } from "@/lib/team";
import type { Member } from "@/services/teamService";
import type { usePersonActions } from "./usePersonActions";

interface PersonPanelProps {
  person: Member;
  people: Member[];
  actions: ReturnType<typeof usePersonActions>;
  onSelect: (id: string) => void;
  onMove: (person: Member, manager: Member) => void;
  onClose: () => void;
}

/** Someone of the org hierarchy beside the chart: who they are, who is above them and who is in their team. */
export const PersonPanel = ({ person, people, actions, onSelect, onMove, onClose }: PersonPanelProps) => {
  const team = people.filter(({ manager }) => manager?.id === person.id);
  return (
    <Sheet open onOpenChange={onClose}>
      <SheetContent className="flex w-full flex-col p-0 sm:max-w-md">
        <PopUpBody className="gap-5">
          <PopUpHeading>
            <div className="flex items-center gap-4 text-left">
              <UserAvatar size="lg" name={person.name} src={person.profile_image_url} />
              <div className="min-w-0">
                <SheetTitle className="truncate">{person.name}</SheetTitle>
                <SheetDescription>{person.job_title ?? "No job title"}</SheetDescription>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  <ToneBadge tone="blue">
                    {levelLabel(person.level)}, {levelHint(person.level ?? 0).toLowerCase()}
                  </ToneBadge>
                  {person.status !== "active" && <StatusBadge kind="user" value={person.status} />}
                </div>
              </div>
            </div>
          </PopUpHeading>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" asChild>
              <Link to={teamUrls.person(person.id)}>
                <UserRound />
                Open Profile
              </Link>
            </Button>
            {actions.mayManage && (
              <Button size="sm" variant="outline" onClick={() => actions.editPerson(person)}>
                <Pencil />
                Edit
              </Button>
            )}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <ActionsMenuTrigger />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">{actions.menuFor(person)}</DropdownMenuContent>
            </DropdownMenu>
          </div>
          <div className="space-y-2">
            <IconLine icon={Building2}>{person.department?.name}</IconLine>
            <IconLine icon={Crown}>{person.role?.name}</IconLine>
            <ContactLines email={person.email} phone={person.phone} />
          </div>
          <section className="space-y-3">
            <h3 className="text-sm font-semibold">Reporting Line</h3>
            <ReportingLine line={lineTo(person.id, people)} />
            {actions.mayManage && !person.manager && (
              <Combobox
                aria-label={`Who ${person.name} reports to`}
                placeholder="Choose their manager"
                searchPlaceholder="Type a name"
                options={managerOptions(people, [person.id]).filter(({ value }) => value)}
                onChange={(id) => {
                  const manager = people.find((one) => one.id === id);
                  if (manager) onMove(person, manager);
                }}
              />
            )}
          </section>
          <section className="space-y-2">
            <h3 className="text-sm font-semibold">{team.length ? `Team (${team.length})` : "Team"}</h3>
            {team.length === 0 && <p className="text-sm text-muted-foreground">Nobody reports to {person.name}.</p>}
            {person.team_size > team.length && (
              <p className="text-xs text-muted-foreground">
                {formatPeople(person.team_size)} in all, on every level below
              </p>
            )}
            <ul>
              {team.map((one) => (
                <li key={one.id}>
                  <button
                    type="button"
                    onClick={() => onSelect(one.id)}
                    className="flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <UserAvatar name={one.name} src={one.profile_image_url} />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">{one.name}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {one.job_title ?? one.role?.name}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        </PopUpBody>
      </SheetContent>
    </Sheet>
  );
};
