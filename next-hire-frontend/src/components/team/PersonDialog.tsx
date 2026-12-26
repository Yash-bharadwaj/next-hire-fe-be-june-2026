import { ValueFormDialog } from "@/components/shared/ValueFormDialog";
import { useAuth } from "@/contexts/AuthContext";
import { useAction } from "@/hooks/useAction";
import { useDepartments, usePeople, useRefreshTeam, useRoles } from "@/hooks/useTeam";
import { departmentOptions, managerOptions, NAME_FIELDS, NO_DEPARTMENT } from "@/lib/team";
import type { FormField } from "@/lib/valueForm";
import { teamService, type Invitation, type Member, type PersonEdit } from "@/services/teamService";

interface PersonDialogProps {
  /** Left out: someone new. */
  person?: Member;
  /** Who someone new reports to, when that is known already. */
  managerId?: string;
  onClose: () => void;
  /** Someone new was invited, or an invitation went to another address. */
  onInvited: (invitation: Invitation) => void;
}

/** The one form for people in the team, wherever they are added or changed. */
export const PersonDialog = ({ person, managerId, onClose, onInvited }: PersonDialogProps) => {
  const { user } = useAuth();
  const people = usePeople().data ?? [];
  const departments = useDepartments().data ?? [];
  const roles = useRoles().data?.roles;
  const refresh = useRefreshTeam();
  const { busy, run } = useAction();
  // Its choices decide what the form starts with.
  if (!roles) return null;

  const hasJoined = person && person.status !== "invited";
  const isMe = person?.id === user?.id;
  const fields: FormField[] = [
    ...NAME_FIELDS,
    ...(hasJoined
      ? []
      : [{ name: "email", label: "Email", type: "email", required: true, placeholder: "name@company.com" } as const]),
    { name: "phone", label: "Phone", placeholder: "Enter phone number" },
    { name: "job_title", label: "Job Title", placeholder: "e.g., Senior Recruiter" },
    ...(isMe
      ? []
      : [
          {
            name: "role_id",
            label: "Role",
            type: "select",
            required: true,
            options: roles.map(({ id, name }) => ({ value: id, label: name })),
            hint: "Decides what they can see and do",
          } as const,
        ]),
    {
      name: "department_id",
      label: "Department",
      type: "search",
      options: [NO_DEPARTMENT, ...departmentOptions(departments)],
      hint: "Where they work",
    },
    {
      name: "manager_id",
      label: "Reports To",
      type: "search",
      options: managerOptions(people, person && [person.id]),
      hint: "Their level follows from this",
    },
  ];

  const save = async ({ email, ...values }: Record<string, unknown>) => {
    const edit = values as PersonEdit;
    const done = person
      ? await run(
          async () => {
            // The address goes first: when it is refused, nothing has changed yet.
            const isNewAddress = email && String(email).toLowerCase() !== person.email;
            const invitation = isNewAddress ? await teamService.inviteAgain(person.id, String(email)) : undefined;
            await teamService.updatePerson(person.id, {
              ...edit,
              updated_at: invitation ? undefined : person.updated_at,
            });
            return { invitation };
          },
          { success: "Changes saved", failure: "Couldn't save the changes" },
        )
      : await run(async () => ({ invitation: await teamService.invite({ ...edit, email: String(email) }) }), {
          failure: "Couldn't add this user",
        });
    if (!done) return;
    await refresh();
    onClose();
    if (done.invitation) onInvited(done.invitation);
  };

  return (
    <ValueFormDialog
      title={person ? "Edit User" : "Add User"}
      description={
        hasJoined
          ? `Signs in as ${person.email}`
          : person
            ? "They were invited and haven't joined yet."
            : "They get an email with a link to choose a password and sign in."
      }
      confirmText={person ? "Save Changes" : "Send Invitation"}
      size="lg"
      busy={busy}
      fields={fields}
      record={
        person
          ? {
              ...person,
              role_id: person.role?.id,
              department_id: person.department?.id,
              manager_id: person.manager?.id,
            }
          : { role_id: roles.find((role) => role.is_default)?.id, manager_id: managerId }
      }
      onSave={save}
      onClose={onClose}
    />
  );
};
