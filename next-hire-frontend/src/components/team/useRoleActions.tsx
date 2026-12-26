import { useState, type ReactNode } from "react";
import { Copy, Eye, Pencil, Star, Trash2 } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { MoveToDialog } from "@/components/team/MoveToDialog";
import { RoleDialog } from "@/components/team/RoleDialog";
import { useAuth } from "@/contexts/AuthContext";
import { useAccess } from "@/hooks/useAccess";
import { useAction } from "@/hooks/useAction";
import { useConfirm } from "@/hooks/use-confirm";
import { useRefreshTeam, useRoles } from "@/hooks/useTeam";
import { formatPeople, teamUrls } from "@/lib/team";
import { teamService, type TeamRole } from "@/services/teamService";

type Open = { kind: "create"; from?: TeamRole } | { kind: "edit" | "delete"; role: TeamRole };

/** Everything that can be done with a role, for both pages that show them. Put `dialogs` somewhere on the page. */
export const useRoleActions = () => {
  const { data } = useRoles();
  const { user } = useAuth();
  const { mayOpen } = useAccess();
  const navigate = useNavigate();
  const confirm = useConfirm();
  const refresh = useRefreshTeam();
  const { busy, runAndConfirm } = useAction();
  const [open, setOpen] = useState<Open | null>(null);
  const close = () => setOpen(null);

  /** The Administrator role is fixed, and nobody changes what they may do themselves. */
  const mayEdit = (role: TeamRole) => !role.is_administrator && role.name !== user?.team_role;

  const remove = async (role: TeamRole, moveTo?: string) => {
    const done = await runAndConfirm(() => teamService.deleteRole(role.id, moveTo), {
      success: "Role deleted",
      failure: "Couldn't delete the role",
    });
    if (!done) return;
    close();
    await refresh();
  };
  const askToRemove = async (role: TeamRole) => {
    if (role.people > 0) return setOpen({ kind: "delete", role });
    const isSure = await confirm({
      title: `Delete the role ${role.name}?`,
      description: "Nobody has it right now.",
      confirmText: "Delete",
      variant: "destructive",
    });
    if (isSure) await remove(role);
  };
  const makeDefault = async (role: TeamRole) => {
    const done = await runAndConfirm(() => teamService.updateRole(role.id, { ...role, is_default: true }), {
      success: `${role.name} is the default role`,
      failure: "Couldn't change the default role",
    });
    if (done) await refresh();
  };

  const menuFor = (role: TeamRole): ReactNode => (
    <>
      {mayEdit(role) && (
        <DropdownMenuItem onClick={() => setOpen({ kind: "edit", role })}>
          <Pencil />
          Edit
        </DropdownMenuItem>
      )}
      <DropdownMenuItem onClick={() => setOpen({ kind: "create", from: role })}>
        <Copy />
        Copy
      </DropdownMenuItem>
      {mayOpen(teamUrls.users) && role.people > 0 && (
        <DropdownMenuItem onClick={() => navigate(`${teamUrls.users}&role=${encodeURIComponent(role.name)}`)}>
          <Eye />
          View Users
        </DropdownMenuItem>
      )}
      {mayEdit(role) && !role.is_default && (
        <>
          <DropdownMenuItem onClick={() => makeDefault(role)}>
            <Star />
            Make Default
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onClick={() => askToRemove(role)}>
            <Trash2 />
            Delete
          </DropdownMenuItem>
        </>
      )}
    </>
  );

  const permissions = data?.permissions ?? [];
  const dialogs = open && (
    <>
      {open.kind === "create" && <RoleDialog isNew role={open.from} permissions={permissions} onClose={close} />}
      {open.kind === "edit" && <RoleDialog isNew={false} role={open.role} permissions={permissions} onClose={close} />}
      {open.kind === "delete" && (
        <MoveToDialog
          title={`Delete the role ${open.role.name}?`}
          description={`First choose another role for its people (${formatPeople(open.role.people)}).`}
          label="Role"
          options={(data?.roles ?? [])
            .filter(({ id }) => id !== open.role.id)
            .map(({ id, name }) => ({ value: id, label: name }))}
          busy={busy}
          onConfirm={(id) => remove(open.role, id)}
          onClose={close}
        />
      )}
    </>
  );

  return { menuFor, dialogs, mayEdit, createRole: () => setOpen({ kind: "create" }) };
};
