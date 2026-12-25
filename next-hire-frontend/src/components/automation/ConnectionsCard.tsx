import { useState } from "react";
import { KeyRound, Pencil, Play, Plus, Trash2 } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { IconButton } from "@/components/shared/IconButton";
import { SectionCard } from "@/components/shared/SectionCard";
import { SimpleTable } from "@/components/shared/SimpleTable";
import { ErrorState } from "@/components/shared/States";
import { StatusBadge, ToneBadge } from "@/components/shared/StatusBadge";
import { Banner } from "@/components/shared/Banner";
import { RowsSkeleton } from "@/components/Skeletons";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/hooks/use-confirm";
import { useAction } from "@/hooks/useAction";
import { useConnections } from "@/hooks/useAutomations";
import { isAllowed } from "@/lib/access";
import { connectionIdOf, hostOf, integrationUrls } from "@/lib/automations";
import { automationService, type Automation, type Connection } from "@/services/automationService";
import { signInLabel } from "./integrations/signIns";
import { ConnectionDialog, SecretDialog } from "./ConnectionDialog";

/** The systems that automations send to, and which automations use them. */
export const ConnectionsCard = ({ automations }: { automations: Automation[] }) => {
  const { data: connections, loading, error, refresh } = useConnections();
  const { runAndConfirm, run } = useAction();
  const confirm = useConfirm();
  const navigate = useNavigate();
  const [editing, setEditing] = useState<Connection | "new" | null>(null);
  const [secret, setSecret] = useState<string>();

  const usedBy = ({ id }: Connection) =>
    automations.filter(({ actions }) => actions.some((action) => connectionIdOf(action) === id)).length;

  const handleDelete = async (connection: Connection) => {
    const agreed = await confirm({
      title: `Delete ${connection.name}?`,
      description: "This action cannot be undone.",
      confirmText: "Delete",
      variant: "destructive",
    });
    if (!agreed) return;
    const messages = { success: "Connection deleted", failure: "Couldn't delete the connection" };
    if (await runAndConfirm(() => automationService.removeConnection(connection.id), messages)) refresh();
  };

  const handleResume = async ({ id }: Connection) => {
    const messages = { success: (text: string) => text, failure: "Couldn't turn the connection on" };
    if (await run(() => automationService.resumeConnection(id), messages)) refresh();
  };

  const handleNewSecret = async (connection: Connection) => {
    const agreed = await confirm({
      title: "Replace the signing secret?",
      description: `${connection.name} will refuse messages until you enter the new secret there, if it checks them.`,
      confirmText: "Replace Secret",
    });
    if (!agreed) return;
    const messages = { success: "New secret created", failure: "Couldn't create a new secret" };
    const made = await run(() => automationService.replaceSecret(connection.id), messages);
    if (made) setSecret(made.signing_secret);
  };

  return (
    <SectionCard
      title="Connections"
      tone="blue"
      action={
        <Button variant="outline" size="sm" onClick={() => setEditing("new")}>
          <Plus />
          Add Connection
        </Button>
      }
    >
      {loading ? (
        <RowsSkeleton label="Loading connections" rows={2} />
      ) : !connections ? (
        <ErrorState compact message={error} onRetry={refresh} />
      ) : (
        <div className="space-y-3">
          {connections
            .filter(({ paused_at, paused_by }) => paused_at && paused_by)
            .map((connection) => (
              <Banner
                key={connection.id}
                tone="warning"
                title={`${connection.name} is paused: ${connection.paused_by!.title}`}
                action={
                  <Button variant="outline" size="sm" onClick={() => handleResume(connection)}>
                    <Play />
                    Turn On Again
                  </Button>
                }
              >
                <p>
                  New messages wait, and go out when you turn it on again or change the address or key. Failed ones can
                  be sent again from the Event Manager.
                </p>
              </Banner>
            ))}
          <SimpleTable
            rows={connections}
            rowKey={({ id }) => id}
            emptyText="No connections yet. Add the system that has to receive your webhooks."
            columns={[
              { header: "Name", className: "font-medium", cell: ({ name }) => name },
              {
                header: "Address",
                // The rest of an address can work like a password.
                cell: ({ url }) => <span className="block max-w-xs truncate text-muted-foreground">{hostOf(url)}</span>,
              },
              { header: "Sign-In", cell: ({ sign_in }) => signInLabel(sign_in?.type) },
              {
                header: "Used By",
                cell: (connection) => {
                  const count = usedBy(connection);
                  return count ? `${count} event${count === 1 ? "" : "s"}` : "Nothing yet";
                },
              },
              {
                header: "Status",
                cell: ({ paused_at, state }) =>
                  paused_at ? (
                    <ToneBadge tone="yellow">Paused</ToneBadge>
                  ) : (
                    <StatusBadge kind="connection" value={state} />
                  ),
              },
              {
                header: "Actions",
                align: "right",
                cell: (connection) =>
                  isAllowed(connection, "automation.manageConnection") && (
                    <div className="flex justify-end gap-1">
                      {connection.paused_at && (
                        <IconButton label="Turn On" icon={Play} onClick={() => handleResume(connection)} />
                      )}
                      <IconButton
                        label="Edit Connection"
                        icon={Pencil}
                        onClick={() =>
                          connection.takes_events
                            ? setEditing(connection)
                            : navigate(
                                connection.integration === "own"
                                  ? integrationUrls.edit(connection.id)
                                  : integrationUrls.list,
                              )
                        }
                      />
                      {connection.takes_events && (
                        <IconButton
                          label="Replace Signing Secret"
                          icon={KeyRound}
                          onClick={() => handleNewSecret(connection)}
                        />
                      )}
                      <IconButton
                        label="Delete Connection"
                        icon={Trash2}
                        danger
                        onClick={() => handleDelete(connection)}
                      />
                    </div>
                  ),
              },
            ]}
          />
        </div>
      )}
      {editing && (
        <ConnectionDialog
          connection={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            refresh();
          }}
        />
      )}
      {secret && <SecretDialog secret={secret} onClose={() => setSecret(undefined)} />}
    </SectionCard>
  );
};
