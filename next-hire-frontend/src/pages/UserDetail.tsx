import { useState } from "react";
import { useParams } from "react-router-dom";
import {
  Briefcase,
  Building2,
  CalendarCheck,
  CalendarPlus,
  ChevronRight,
  ClipboardList,
  Clock,
  Crown,
  LogIn,
  Mail,
  Network,
  Pencil,
  Phone,
  Trophy,
  UserCheck,
  UserPlus,
  UserX,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { Link } from "react-router-dom";
import { ActionsMenuTrigger } from "@/components/ActionsMenuTrigger";
import { PersonName } from "@/components/team/PersonName";
import { ReportingLine } from "@/components/team/ReportingLine";
import { usePersonActions } from "@/components/team/usePersonActions";
import { DetailHeader } from "@/components/shared/DetailHeader";
import { SectionCard } from "@/components/shared/SectionCard";
import { EmptyState, RecordError } from "@/components/shared/States";
import { StatusBadge, ToneBadge } from "@/components/shared/StatusBadge";
import { Timeline, type TimelineEvent } from "@/components/shared/Timeline";
import { UserAvatar } from "@/components/shared/UserAvatar";
import { DetailSkeleton } from "@/components/Skeletons";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useAuth } from "@/contexts/AuthContext";
import { useAccess } from "@/hooks/useAccess";
import { useGoBack } from "@/hooks/useGoBack";
import { usePeople, usePerson } from "@/hooks/useTeam";
import { automationUrls } from "@/lib/automations";
import { cn } from "@/lib/utils";
import { formatDate, formatDateTime } from "@/lib/format";
import { describeChange, isPresent, levelHint, levelLabel, lineTo, teamUrls } from "@/lib/team";
import type { Member, OpenWork, TeamChange } from "@/services/teamService";

const CHANGE_ICONS: Record<string, { icon: LucideIcon; tone: TimelineEvent["tone"] }> = {
  invited: { icon: UserPlus, tone: "yellow" },
  joined: { icon: UserCheck, tone: "green" },
  activated: { icon: UserCheck, tone: "green" },
  deactivated: { icon: UserX, tone: "red" },
  manager: { icon: Network, tone: "blue" },
  role: { icon: Crown, tone: "purple" },
  department: { icon: Building2, tone: "orange" },
};

const toEvent = (change: TeamChange): TimelineEvent => {
  const { label, detail } = describeChange(change);
  return {
    label,
    detail: change.actor_name ? `${detail}, by ${change.actor_name}` : detail,
    at: change.created_at,
    ...(CHANGE_ICONS[change.kind] ?? { icon: Pencil, tone: "blue" }),
  };
};

interface WorkEntry {
  label: string;
  count: number;
  icon: LucideIcon;
  /** The list with exactly these records. */
  to?: string;
  onClick?: () => void;
}

const WorkBox = ({ label, count, icon: Icon, to, onClick }: WorkEntry) => {
  const className = "flex w-full items-center gap-3 rounded-lg border bg-card p-3 text-left";
  const content = (
    <>
      <Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1">
        <span className="block text-lg font-semibold leading-6">{count}</span>
        <span className="block text-xs text-muted-foreground">{label}</span>
      </span>
    </>
  );
  if (!to && !onClick) return <div className={className}>{content}</div>;
  const clickable = cn(
    className,
    "transition-colors hover:border-primary/50 hover:bg-accent/40",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
  );
  const inside = (
    <>
      {content}
      <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground/70" />
    </>
  );
  return to ? (
    <Link to={to} className={clickable}>
      {inside}
    </Link>
  ) : (
    <button type="button" onClick={onClick} className={clickable}>
      {inside}
    </button>
  );
};

/** What someone still has to do. Each number opens the list with exactly those records. */
const WorkList = ({ person, work }: { person: Member; work: OpenWork }) => {
  const { user } = useAuth();
  const { mayOpen } = useAccess();
  const [showingEvents, setShowingEvents] = useState(false);
  const listAt = (path: string) =>
    work.may_open && mayOpen(path) ? `${path}?open_work_of=${encodeURIComponent(person.id)}` : undefined;
  const isMe = user?.id === person.id;
  const entries: WorkEntry[] = [
    { label: "Open Jobs", count: work.jobs, icon: Briefcase, to: listAt("/dashboard/jobs") },
    { label: "Business Partners", count: work.clients, icon: Building2, to: listAt("/dashboard/business-partners") },
    { label: "Open Tasks", count: work.tasks, icon: ClipboardList, to: listAt("/dashboard/calendar") },
    {
      label: "Planned Interviews",
      count: work.interviews.length,
      icon: CalendarCheck,
      to: listAt("/dashboard/interviews"),
    },
    { label: "Running Placements", count: work.placements, icon: Trophy, to: listAt("/dashboard/placements") },
    {
      label: "Events Switched On",
      count: work.events,
      icon: Zap,
      // Everyone only sees their own events there.
      ...(isMe && mayOpen(automationUrls.list)
        ? { to: automationUrls.switchedOn }
        : { onClick: () => setShowingEvents(true) }),
    },
  ];
  return (
    <>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {entries.map((entry) => (
          <li key={entry.label} className="flex">
            <WorkBox {...entry} />
          </li>
        ))}
      </ul>
      <Dialog open={showingEvents} onOpenChange={setShowingEvents}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Events Switched On</DialogTitle>
            <DialogDescription>
              They work with the access of {person.name}, who is the only one who can change them.
            </DialogDescription>
          </DialogHeader>
          {work.event_names?.length ? (
            <ul className="divide-y text-sm">
              {work.event_names.map((name, index) => (
                <li key={index} className="py-2 [overflow-wrap:anywhere]">
                  {name}
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState compact icon={Zap} title="No event is switched on" />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
};

const PersonPage = ({ person, work, history }: { person: Member; work?: OpenWork; history?: TeamChange[] }) => {
  const goBack = useGoBack(teamUrls.chart);
  const { mayManage, menuFor, dialogs, editPerson, addPerson } = usePersonActions({ onRemoved: goBack });
  const people = usePeople().data ?? [];
  const team = people.filter((one) => one.manager?.id === person.id && isPresent(one));

  return (
    <div className="space-y-4">
      {dialogs}
      <DetailHeader
        onBack={goBack}
        media={<UserAvatar size="lg" name={person.name} src={person.profile_image_url} />}
        title={person.name}
        description={person.job_title}
        badges={
          <>
            <StatusBadge kind="user" value={person.status} />
            {person.level !== null && (
              <ToneBadge tone="blue" title={levelHint(person.level)}>
                {levelLabel(person.level)}
              </ToneBadge>
            )}
          </>
        }
        actions={
          <>
            {mayManage && (
              <Button onClick={() => editPerson(person)}>
                <Pencil />
                Edit
              </Button>
            )}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <ActionsMenuTrigger size="default" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">{menuFor(person)}</DropdownMenuContent>
            </DropdownMenu>
          </>
        }
        facts={[
          { icon: Crown, label: "Role", value: person.role?.name },
          { icon: Building2, label: "Department", value: person.department?.name },
          { icon: Mail, label: "Email", value: <a href={`mailto:${person.email}`}>{person.email}</a> },
          { icon: Phone, label: "Phone", value: person.phone && <a href={`tel:${person.phone}`}>{person.phone}</a> },
          { icon: CalendarPlus, label: "Added", value: `Added ${formatDate(person.created_at)}` },
          {
            icon: LogIn,
            label: "Last sign in",
            value: person.last_login_at && `Last signed in ${formatDateTime(person.last_login_at)}`,
          },
          {
            icon: Clock,
            label: "Invitation",
            value: person.invite_expires_at && `Invitation valid until ${formatDate(person.invite_expires_at)}`,
          },
        ]}
      />

      <div className="grid items-start gap-4 lg:grid-cols-2">
        {isPresent(person) && (
          <SectionCard
            title="Reporting Line"
            action={
              <Button variant="outline" size="sm" asChild>
                <Link to={teamUrls.inChart(person.id)}>
                  <Network />
                  Org Hierarchy
                </Link>
              </Button>
            }
          >
            <ReportingLine line={lineTo(person.id, people)} />
          </SectionCard>
        )}
        {isPresent(person) && (
          <SectionCard
            title={team.length > 0 ? `Team (${team.length})` : "Team"}
            action={
              mayManage && (
                <Button variant="outline" size="sm" onClick={() => addPerson(person.id)}>
                  <UserPlus />
                  Add User
                </Button>
              )
            }
          >
            {team.length === 0 ? (
              <EmptyState compact title={`Nobody reports to ${person.name}`} />
            ) : (
              <ul className="space-y-3">
                {team.map((one) => (
                  <li key={one.id}>
                    <PersonName person={one} detail={one.job_title ?? one.role?.name} />
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>
        )}
        {work && (
          <SectionCard title="Open Work">
            <WorkList person={person} work={work} />
          </SectionCard>
        )}
        {history && (
          <SectionCard title="History">
            {history.length === 0 ? (
              <EmptyState compact title="Nothing has changed yet" />
            ) : (
              <Timeline events={history.map(toEvent)} />
            )}
          </SectionCard>
        )}
      </div>
    </div>
  );
};

const UserDetail = () => {
  const { id = "" } = useParams();
  const { data, loading, error, errorStatus, refresh } = usePerson(id);
  if (loading) return <DetailSkeleton label="Loading user" />;
  if (!data) return <RecordError what="user" error={error} errorStatus={errorStatus} onRetry={refresh} />;
  return <PersonPage key={id} person={data.person} work={data.open_work} history={data.history} />;
};

export default UserDetail;
