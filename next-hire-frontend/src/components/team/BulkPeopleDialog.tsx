import { ValueFormDialog } from "@/components/shared/ValueFormDialog";
import { useAction } from "@/hooks/useAction";
import { useDepartments, usePeople, useRefreshTeam, useRoles } from "@/hooks/useTeam";
import { departmentOptions, formatPeople, managerOptions, NO_DEPARTMENT } from "@/lib/team";
import type { FormField } from "@/lib/valueForm";
import { teamService, type Member } from "@/services/teamService";

export type BulkField = "role_id" | "department_id" | "manager_id";

const TITLES: Record<BulkField, string> = {
  role_id: "Change Role",
  department_id: "Change Department",
  manager_id: "Change Who They Report To",
};

/** Gives several people the same role, department or manager. */
export const BulkPeopleDialog = ({
  field,
  people,
  onClose,
}: {
  field: BulkField;
  people: Member[];
  onClose: () => void;
}) => {
  const team = usePeople().data ?? [];
  const departments = useDepartments().data ?? [];
  const roles = useRoles().data?.roles ?? [];
  const refresh = useRefreshTeam();
  const { busy, runAndConfirm } = useAction();
  const ids = people.map(({ id }) => id);

  const FIELDS: Record<BulkField, FormField> = {
    role_id: {
      name: "role_id",
      label: "Role",
      type: "select",
      required: true,
      options: roles.map(({ id, name }) => ({ value: id, label: name })),
    },
    department_id: {
      name: "department_id",
      label: "Department",
      type: "search",
      options: [NO_DEPARTMENT, ...departmentOptions(departments)],
    },
    manager_id: { name: "manager_id", label: "Reports To", type: "search", options: managerOptions(team, ids) },
  };

  const save = async (values: Record<string, unknown>) => {
    const done = await runAndConfirm(() => teamService.updatePeople(ids, values), {
      success: `${formatPeople(people.length)} changed`,
      failure: "Couldn't save the changes",
    });
    if (!done) return;
    await refresh();
    onClose();
  };

  return (
    <ValueFormDialog
      title={TITLES[field]}
      description={`For ${people.length === 1 ? people[0].name : formatPeople(people.length)}. If it isn't possible for one of them, nobody is changed.`}
      confirmText="Save Changes"
      size="sm"
      busy={busy}
      fields={[FIELDS[field]]}
      onSave={save}
      onClose={onClose}
    />
  );
};
