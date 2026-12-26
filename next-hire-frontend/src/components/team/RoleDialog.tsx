import { useState } from "react";
import { toast } from "sonner";
import { CheckField } from "@/components/shared/CheckField";
import { groupBy } from "@/components/shared/JobGroup";
import { ValueFormDialog } from "@/components/shared/ValueFormDialog";
import { Button } from "@/components/ui/button";
import { useAction } from "@/hooks/useAction";
import { useRefreshTeam } from "@/hooks/useTeam";
import { REACHES, togglePermission } from "@/lib/team";
import type { FormField } from "@/lib/valueForm";
import { cn } from "@/lib/utils";
import { teamService, type Permission, type Reach, type RoleEdit, type TeamRole } from "@/services/teamService";

const FIELDS: FormField[] = [
  { name: "name", label: "Name", required: true, placeholder: "e.g., Senior Recruiter" },
  { name: "description", label: "Description", placeholder: "What people with this role do" },
];

interface RoleDialogProps {
  /** The role to change, or the one to start a new role from. */
  role?: TeamRole;
  isNew: boolean;
  permissions: Permission[];
  onClose: () => void;
}

/** Creates or changes a role: its name, whose work it covers and what it allows. */
export const RoleDialog = ({ role, isNew, permissions, onClose }: RoleDialogProps) => {
  const [reach, setReach] = useState<Reach>(role?.reach ?? "own");
  const [allowed, setAllowed] = useState<string[]>(role?.permissions ?? []);
  const [isDefault, setIsDefault] = useState(!isNew && !!role?.is_default);
  const refresh = useRefreshTeam();
  const { busy, runAndConfirm } = useAction();

  const save = async (values: Record<string, unknown>) => {
    if (allowed.length === 0) return void toast.error("Choose at least one permission");
    const edit = { ...values, reach, permissions: allowed, is_default: isDefault } as RoleEdit;
    const done = await runAndConfirm(
      () =>
        isNew || !role
          ? teamService.createRole(edit)
          : teamService.updateRole(role.id, { ...edit, updated_at: role.updated_at }),
      { success: isNew ? "Role created" : "Changes saved", failure: "Couldn't save the role" },
    );
    if (!done) return;
    await refresh();
    onClose();
  };

  return (
    <ValueFormDialog
      title={isNew ? "Create Role" : "Edit Role"}
      description={
        !isNew && role?.people
          ? `Changes apply at once to everyone with this role (${role.people}).`
          : "A role says what someone may do, and whose work they see."
      }
      confirmText={isNew ? "Create Role" : "Save Changes"}
      size="lg"
      busy={busy}
      fields={FIELDS}
      record={role && { ...role, name: isNew ? `${role.name} Copy` : role.name }}
      onSave={save}
      onClose={onClose}
    >
      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-medium text-foreground/80">Whose Work They See</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {Object.entries(REACHES).map(([value, { label, description }]) => (
            <label
              key={value}
              className={cn(
                "flex cursor-pointer gap-2.5 rounded-lg border p-3 transition-colors hover:bg-surface",
                reach === value && "border-primary bg-primary/5",
              )}
            >
              <input
                type="radio"
                name="reach"
                checked={reach === value}
                onChange={() => setReach(value as Reach)}
                className="mt-0.5 size-4 shrink-0 accent-primary"
              />
              <span>
                <span className="block text-sm font-medium">{label}</span>
                <span className="block text-xs text-muted-foreground">{description}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-2 text-sm font-medium text-foreground/80">Permissions</legend>
        <div className="divide-y rounded-lg border">
          {groupBy(permissions, ({ group }) => group).map(([group, entries]) => {
            const missing = entries.filter(({ key }) => !allowed.includes(key));
            return (
              <div key={group} className="p-3">
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="text-sm font-semibold">{group}</h3>
                  {entries.length > 1 && (
                    <Button
                      type="button"
                      variant="link"
                      size="sm"
                      className="h-auto p-0 text-xs"
                      aria-label={`${missing.length ? "Select all" : "Clear"} in ${group}`}
                      onClick={() =>
                        setAllowed((known) =>
                          missing.length
                            ? missing.reduce(
                                (all, { key }) => (all.includes(key) ? all : togglePermission(all, key, permissions)),
                                known,
                              )
                            : known.filter((key) => !entries.some((entry) => entry.key === key)),
                        )
                      }
                    >
                      {missing.length ? "Select All" : "Clear"}
                    </Button>
                  )}
                </div>
                <div className="grid gap-x-4 gap-y-2.5 sm:grid-cols-2">
                  {entries.map(({ key, label, description }) => (
                    <CheckField
                      key={key}
                      checked={allowed.includes(key)}
                      onChange={() => setAllowed((known) => togglePermission(known, key, permissions))}
                      label={
                        <>
                          <span className="block">{label}</span>
                          <span className="block text-xs text-muted-foreground">{description}</span>
                        </>
                      }
                    />
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </fieldset>
      <CheckField
        checked={isDefault}
        onChange={setIsDefault}
        // Another role takes this over when it becomes the default itself.
        disabled={!isNew && role?.is_default}
        label="Default role, for everyone who signs up without an invitation"
      />
    </ValueFormDialog>
  );
};
