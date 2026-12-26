import { useState, type ReactNode } from "react";
import { Mail, MailX, Network, Pencil, Send, UserCheck, UserPlus, UserX } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { DeactivateDialog } from "@/components/team/DeactivateDialog";
import { InvitationDialog } from "@/components/team/InvitationDialog";
import { PersonDialog } from "@/components/team/PersonDialog";
import { useAuth } from "@/contexts/AuthContext";
import { useAccess } from "@/hooks/useAccess";
import { useAction } from "@/hooks/useAction";
import { useConfirm } from "@/hooks/use-confirm";
import { useRefreshTeam } from "@/hooks/useTeam";
import { emailEveryone } from "@/lib/bulk";
import { isPresent, teamUrls } from "@/lib/team";
import { teamService, type Invitation, type Member } from "@/services/teamService";

type Open =
  | { kind: "add"; managerId?: string }
  | { kind: "edit" | "deactivate"; person: Member }
  | { kind: "invitation"; invitation: Invitation };

/**
 * Everything that can be done with a person in the team. The list, their page
 * and the org hierarchy all offer the same: `menuFor` gives the entries of the
 * menu, and `dialogs` has to be somewhere on the page.
 */
export const usePersonActions = ({ onRemoved }: { onRemoved?: () => void } = {}) => {
  const { user } = useAuth();
  const { may } = useAccess();
  const mayManage = may("team.manage");
  const navigate = useNavigate();
  const confirm = useConfirm();
  const refresh = useRefreshTeam();
  const { run, runAndConfirm } = useAction();
  const [open, setOpen] = useState<Open | null>(null);
  const close = () => setOpen(null);

  const inviteAgain = async (person: Member) => {
    const invitation = await run(() => teamService.inviteAgain(person.id), { failure: "Couldn't send the invitation" });
    if (!invitation) return;
    await refresh();
    setOpen({ kind: "invitation", invitation });
  };

  const withdraw = async (person: Member) => {
    const isSure = await confirm({
      title: `Withdraw the invitation for ${person.name}?`,
      description: `Their link stops working and they leave the list. You can invite them again later.${
        person.reports > 0 ? ` Their team reports to ${person.manager?.name ?? "nobody"} from then on.` : ""
      }`,
      confirmText: "Withdraw",
      variant: "destructive",
    });
    if (!isSure) return;
    const done = await runAndConfirm(() => teamService.withdrawInvitation(person.id), {
      success: "Invitation withdrawn",
      failure: "Couldn't withdraw the invitation",
    });
    if (!done) return;
    onRemoved?.();
    await refresh();
  };

  const activate = async (person: Member) => {
    const done = await runAndConfirm(() => teamService.activate(person.id), {
      success: `${person.name} can sign in again`,
      failure: "Couldn't activate this user",
    });
    if (done) await refresh();
  };

  const menuFor = (person: Member): ReactNode => (
    <>
      {mayManage && (
        <DropdownMenuItem onClick={() => setOpen({ kind: "edit", person })}>
          <Pencil />
          Edit User
        </DropdownMenuItem>
      )}
      {mayManage && isPresent(person) && (
        <DropdownMenuItem onClick={() => setOpen({ kind: "add", managerId: person.id })}>
          <UserPlus />
          Add Someone to Their Team
        </DropdownMenuItem>
      )}
      {isPresent(person) && (
        <DropdownMenuItem onClick={() => navigate(teamUrls.inChart(person.id))}>
          <Network />
          Show in Org Hierarchy
        </DropdownMenuItem>
      )}
      <DropdownMenuItem onClick={() => emailEveryone([person.email])}>
        <Mail />
        Send Email
      </DropdownMenuItem>
      {mayManage && person.status === "invited" && (
        <>
          <DropdownMenuItem onClick={() => inviteAgain(person)}>
            <Send />
            New Invitation
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onClick={() => withdraw(person)}>
            <MailX />
            Withdraw Invitation
          </DropdownMenuItem>
        </>
      )}
      {mayManage && person.status === "active" && person.id !== user?.id && (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onClick={() => setOpen({ kind: "deactivate", person })}>
            <UserX />
            Deactivate
          </DropdownMenuItem>
        </>
      )}
      {mayManage && person.status === "deactivated" && (
        <DropdownMenuItem onClick={() => activate(person)}>
          <UserCheck />
          Activate
        </DropdownMenuItem>
      )}
    </>
  );

  const showInvitation = (invitation: Invitation) => setOpen({ kind: "invitation", invitation });
  const dialogs = open && (
    <>
      {open.kind === "add" && <PersonDialog managerId={open.managerId} onClose={close} onInvited={showInvitation} />}
      {open.kind === "edit" && <PersonDialog person={open.person} onClose={close} onInvited={showInvitation} />}
      {open.kind === "deactivate" && <DeactivateDialog person={open.person} onClose={close} />}
      {open.kind === "invitation" && <InvitationDialog invitation={open.invitation} onClose={close} />}
    </>
  );

  return {
    mayManage,
    menuFor,
    dialogs,
    addPerson: (managerId?: string) => setOpen({ kind: "add", managerId }),
    editPerson: (person: Member) => setOpen({ kind: "edit", person }),
  };
};
