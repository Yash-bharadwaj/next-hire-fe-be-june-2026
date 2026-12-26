import { Allowed } from "@/components/shared/Allowed";
import { getErrorMessage } from "@/lib/errors";
import { UserAvatar } from "@/components/shared/UserAvatar";
import { useConfirm } from "@/hooks/use-confirm";
import { IconButton } from "@/components/shared/IconButton";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Pencil, Mail, Phone, Trash2, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { BulkUpdateDialog } from "@/components/BulkUpdateDialog";
import { RowsSkeleton } from "@/components/Skeletons";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useTeamMembers } from "@/hooks/useTeamMembers";
import { isAllowed, type WithAccess } from "@/lib/access";
import { formatPersonName } from "@/lib/format";
import {
  recruiterService,
  type JobTeamMember,
  type JobTeamMemberRole,
  type TeamMember,
} from "@/services/recruiterService";

const ROLE_LABELS: Record<JobTeamMemberRole, string> = {
  recruiter: "Recruiter",
  sourcer: "Sourcer",
  account_manager: "Account Manager",
  coordinator: "Coordinator",
  other: "Other",
};

type AssignableRole = "assigned_to" | "primary_recruiter_id" | "account_manager_id";

interface FixedRole {
  label: string;
  person?: TeamMember | null;
  /** The job field that holds this person. Missing when it can't be changed. */
  field?: AssignableRole;
}

/** The people a job always has a place for, taken from the job itself. */
export interface JobPeople extends WithAccess {
  id: string;
  created_by?: string;
  assigned_to?: string | null;
  creator?: TeamMember | null;
  assignee?: TeamMember | null;
  primaryRecruiter?: TeamMember | null;
  accountManager?: TeamMember | null;
}

const getFixedRoles = (job: JobPeople, canAssign: boolean): FixedRole[] => [
  { label: "Created By", person: job.creator },
  { label: "Assigned To", person: job.assignee, field: canAssign ? "assigned_to" : undefined },
  { label: "Primary Recruiter", person: job.primaryRecruiter, field: "primary_recruiter_id" },
  { label: "Account Manager", person: job.accountManager, field: "account_manager_id" },
];

/** Everyone once, with all their roles: who creates a job often recruits for it as well. */
const byPerson = (roles: FixedRole[]) => {
  const people = new Map<string, FixedRole>();
  for (const role of roles) {
    const key = role.person?.id ?? role.label;
    const known = people.get(key);
    people.set(key, known ? { ...known, label: `${known.label}, ${role.label}` } : role);
  }
  return [...people.values()];
};

/** Green for the job's fixed roles, purple for everyone else on the team. */
type Accent = "green" | "purple";
const ROLE_COLORS: Record<Accent, string> = {
  green: "from-green-600 to-blue-600",
  purple: "from-purple-600 to-indigo-600",
};

interface PersonProps {
  person?: TeamMember | null;
  accent: Accent;
  emptyText: string;
}

const PersonName = ({ person, emptyText }: Omit<PersonProps, "accent">) => (
  <div className="flex items-center gap-3">
    <UserAvatar name={formatPersonName(person)} />
    <span className="font-medium text-foreground">{formatPersonName(person) ?? emptyText}</span>
  </div>
);

const TeamMemberCard = ({ person, accent, emptyText, roleLabel }: PersonProps & { roleLabel: string }) => {
  const phone = person?.recruiterProfile?.phone;
  return (
    <Card className="group relative overflow-hidden bg-gradient-to-br from-white via-green-50/30 to-green-100/20 border border-green-200/60 shadow-lg hover:shadow-2xl hover:shadow-green-500/20 transition-all duration-300 hover:border-green-300/80">
      <CardContent className="relative p-6">
        <div className="flex flex-col items-center text-center space-y-4">
          <UserAvatar name={formatPersonName(person)} size="xl" />

          <div className="space-y-2">
            <h4 className="font-semibold text-foreground text-base group-hover:text-green-700 transition-colors">
              {formatPersonName(person) ?? emptyText}
            </h4>
            <p className={`text-sm font-medium bg-gradient-to-r ${ROLE_COLORS[accent]} bg-clip-text text-transparent`}>
              {roleLabel}
            </p>
          </div>

          <StatusBadge kind="user" value={person?.status}>
            {person ? undefined : "Unassigned"}
          </StatusBadge>

          {person && (
            <>
              <div className="space-y-3 w-full">
                <div className="flex items-center justify-center gap-2">
                  <div className="w-8 h-8 bg-gradient-to-br from-blue-100 to-blue-200 rounded-lg flex items-center justify-center">
                    <Mail className="size-4 text-blue-600" />
                  </div>
                  <a
                    href={`mailto:${person.email}`}
                    className="text-sm text-blue-600 hover:text-blue-800 hover:underline font-medium truncate max-w-[180px]"
                  >
                    {person.email}
                  </a>
                </div>
                {phone && (
                  <div className="flex items-center justify-center gap-2">
                    <div className="w-8 h-8 bg-gradient-to-br from-green-100 to-green-200 rounded-lg flex items-center justify-center">
                      <Phone className="size-4 text-green-600" />
                    </div>
                    <a
                      href={`tel:${phone}`}
                      className="text-sm text-green-600 hover:text-green-800 hover:underline font-medium"
                    >
                      {phone}
                    </a>
                  </div>
                )}
              </div>
              <div className="flex gap-2 w-full pt-2">
                <Button size="sm" asChild className="flex-1">
                  <a href={`mailto:${person.email}`}>
                    <Mail className="size-4 mr-1" />
                    Email
                  </a>
                </Button>
                {phone && (
                  <Button size="sm" variant="outline" asChild className="flex-1">
                    <a href={`tel:${phone}`}>
                      <Phone className="size-4 mr-1" />
                      Call
                    </a>
                  </Button>
                )}
              </div>
            </>
          )}
        </div>
      </CardContent>
    </Card>
  );
};

interface JobTeamTabProps {
  job: JobPeople;
  /** Called after one of the job's own roles changes. */
  onJobChanged: () => void;
}

/** Everyone working on a job, and the dialog to change who they are. */
export const JobTeamTab = ({ job, onJobChanged }: JobTeamTabProps) => {
  const confirm = useConfirm();
  const queryClient = useQueryClient();
  const colleagues = useTeamMembers();
  const [managing, setManaging] = useState(false);
  const [changingRole, setChangingRole] = useState<FixedRole | null>(null);
  /** The row being saved: a team member's id, or "new". */
  const [savingId, setSavingId] = useState<string | null>(null);

  const key = ["job-team", job.id];
  const { data, loading, refresh } = useApiQuery({
    key,
    load: async () => (await recruiterService.getJobTeamMembers(job.id)).data.teamMembers ?? [],
    failureMessage: "Couldn't load team members",
  });
  const teamMembers = data ?? [];
  const fixedRoles = getFixedRoles(job, isAllowed(job, "job.assign"));
  const colleaguesToAdd = colleagues.filter(
    (colleague) =>
      !teamMembers.some((member) => member.user_id === colleague.id) &&
      !fixedRoles.some((role) => role.person?.id === colleague.id),
  );

  const save = async (rowId: string, change: () => Promise<unknown>, success: string, failure: string) => {
    setSavingId(rowId);
    try {
      await change();
      toast.success(success);
    } catch (err) {
      toast.error(getErrorMessage(err, failure));
    } finally {
      setSavingId(null);
    }
  };

  const updateTeam = (update: (members: JobTeamMember[]) => JobTeamMember[]) =>
    queryClient.setQueryData<JobTeamMember[]>(key, (current) => current && update(current));

  // The new person starts as "Other"; their role can be set in their own row.
  const handleAdd = (userId: string) =>
    save(
      "new",
      async () => {
        await recruiterService.addJobTeamMember(job.id, { user_id: userId, role: "other" });
        await refresh();
      },
      "Team member added",
      "Couldn't add team member",
    );

  const handleRoleChange = (memberId: string, role: JobTeamMemberRole) =>
    save(
      memberId,
      async () => {
        await recruiterService.updateJobTeamMember(memberId, { role });
        updateTeam((members) => members.map((member) => (member.id === memberId ? { ...member, role } : member)));
      },
      "Role updated",
      "Couldn't update role",
    );

  const handleRemove = async (memberId: string) => {
    if (
      !(await confirm({
        title: "Remove this person from the job team?",
        description: "You can add them again later.",
        confirmText: "Remove",
        variant: "destructive",
      }))
    )
      return;
    await save(
      memberId,
      async () => {
        await recruiterService.removeJobTeamMember(memberId);
        updateTeam((members) => members.filter((member) => member.id !== memberId));
      },
      "Team member removed",
      "Couldn't remove team member",
    );
  };

  const handleAssign = async (userId: string) => {
    const field = changingRole?.field;
    if (!field) return;
    try {
      await recruiterService.updateJob(job.id, { [field]: userId });
      toast.success("Team updated");
      onJobChanged();
    } catch (err) {
      toast.error(getErrorMessage(err, "Couldn't update assignment"));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h3 className="text-base font-semibold text-foreground">Team Members</h3>
        <Allowed rule="job.manage" on={job}>
          <Dialog open={managing} onOpenChange={setManaging}>
            <DialogTrigger asChild>
              <Button>
                <UserPlus />
                Add/Edit Member
              </Button>
            </DialogTrigger>
            <DialogContent size="xl">
              <DialogHeader>
                <DialogTitle className="text-base font-semibold text-foreground">Manage Team Members</DialogTitle>
                <DialogDescription>Add, change or remove the people working on this job.</DialogDescription>
              </DialogHeader>
              <div className="bg-gradient-to-r from-green-50 to-blue-50 rounded-lg p-6 border border-green-200/30">
                <Table>
                  <TableHeader>
                    <TableRow>
                      {["Name", "Role", "Email", "Status", "Actions"].map((heading) => (
                        <TableHead key={heading}>{heading}</TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {fixedRoles.map((role) => (
                      <TableRow key={role.label}>
                        <TableCell>
                          <PersonName person={role.person} emptyText="Not assigned" />
                        </TableCell>
                        <TableCell className="text-foreground/80">{role.label}</TableCell>
                        <TableCell className="text-sm text-muted-foreground">{role.person?.email ?? "—"}</TableCell>
                        <TableCell>
                          <StatusBadge kind="user" value={role.person?.status}>
                            {role.person ? undefined : "—"}
                          </StatusBadge>
                        </TableCell>
                        <TableCell>
                          {role.field && (
                            <IconButton
                              label={`Change ${role.label}`}
                              icon={Pencil}
                              variant="outline"
                              onClick={() => setChangingRole(role)}
                            />
                          )}
                        </TableCell>
                      </TableRow>
                    ))}

                    {teamMembers.map(({ id, member, role }) => (
                      <TableRow key={id}>
                        <TableCell>
                          <PersonName person={member} emptyText="Unknown" />
                        </TableCell>
                        <TableCell>
                          <Select
                            value={role}
                            onValueChange={(value) => handleRoleChange(id, value as JobTeamMemberRole)}
                            disabled={savingId === id}
                          >
                            <SelectTrigger aria-label="Role" className="w-40">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {Object.entries(ROLE_LABELS).map(([value, label]) => (
                                <SelectItem key={value} value={value}>
                                  {label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">{member?.email ?? "—"}</TableCell>
                        <TableCell>
                          <StatusBadge kind="user" value={member?.status}>
                            {member ? undefined : "—"}
                          </StatusBadge>
                        </TableCell>
                        <TableCell>
                          <IconButton
                            label={`Remove ${formatPersonName(member) ?? "team member"}`}
                            icon={Trash2}
                            danger
                            variant="outline"
                            loading={savingId === id}
                            onClick={() => handleRemove(id)}
                          />
                        </TableCell>
                      </TableRow>
                    ))}

                    <TableRow>
                      <TableCell>
                        <Select value="" onValueChange={handleAdd} disabled={savingId === "new"}>
                          <SelectTrigger aria-label="Add a team member">
                            <SelectValue placeholder={savingId === "new" ? "Adding..." : "Select user to add..."} />
                          </SelectTrigger>
                          <SelectContent>
                            {colleaguesToAdd.map((colleague) => (
                              <SelectItem key={colleague.id} value={colleague.id}>
                                {formatPersonName(colleague)}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </TableCell>
                      <TableCell colSpan={4} className="text-muted-foreground text-sm">
                        {colleaguesToAdd.length > 0
                          ? "Select a user from the dropdown to add them to the team"
                          : "Everyone is already on this team"}
                      </TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setManaging(false)}>
                  Close
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </Allowed>
      </div>

      <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-6">
        {byPerson(fixedRoles).map((role) => (
          <TeamMemberCard
            key={role.label}
            person={role.person}
            accent="green"
            emptyText="Not assigned"
            roleLabel={role.label}
          />
        ))}
        {loading ? (
          <RowsSkeleton label="Loading team members" />
        ) : (
          teamMembers.map(({ id, member, role }) => (
            <TeamMemberCard
              key={id}
              person={member}
              accent="purple"
              emptyText="Unknown"
              roleLabel={ROLE_LABELS[role]}
            />
          ))
        )}
      </div>

      <BulkUpdateDialog
        open={!!changingRole}
        onOpenChange={(open) => !open && setChangingRole(null)}
        title={`Change ${changingRole?.label ?? "role"}`}
        description="Choose who takes this role on the job."
        label="Recruiter"
        options={colleagues.map((colleague) => ({
          value: colleague.id,
          label: formatPersonName(colleague) ?? colleague.email,
        }))}
        onApply={handleAssign}
      />
    </div>
  );
};
