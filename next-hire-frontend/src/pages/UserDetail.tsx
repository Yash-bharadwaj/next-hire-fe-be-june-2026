import { useParams } from "react-router-dom";
import {
  Briefcase,
  Building2,
  CalendarCheck,
  CalendarPlus,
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
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useGoBack } from "@/hooks/useGoBack";
import { usePeople, usePerson } from "@/hooks/useTeam";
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

const WorkList = ({ work }: { work: OpenWork }) => {
  const entries = [
    { label: "Open Jobs", count: work.jobs, icon: Briefcase },
    { label: "Business Partners", count: work.clients, icon: Building2 },
    { label: "Open Tasks", count: work.tasks, icon: ClipboardList },
    { label: "Planned Interviews", count: work.interviews.length, icon: CalendarCheck },
    { label: "Running Placements", count: work.placements, icon: Trophy },
    { label: "Events Switched On", count: work.events, icon: Zap },
  ];
  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {entries.map(({ label, count, icon: Icon }) => (
        <div key={label} className="flex items-center gap-3 rounded-lg border bg-card p-3">
          <Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
          <div className="flex min-w-0 flex-col-reverse">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="text-lg font-semibold leading-6">{count}</dd>
          </div>
        </div>
      ))}
    </dl>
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
            <WorkList work={work} />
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
