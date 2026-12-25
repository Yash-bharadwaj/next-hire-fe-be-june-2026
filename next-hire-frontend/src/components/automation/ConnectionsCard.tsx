import { useState } from "react";
import { KeyRound, Pencil, Plus, Trash2 } from "lucide-react";
import { IconButton } from "@/components/shared/IconButton";
import { SectionCard } from "@/components/shared/SectionCard";
import { SimpleTable } from "@/components/shared/SimpleTable";
import { ErrorState } from "@/components/shared/States";
import { RowsSkeleton } from "@/components/Skeletons";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/hooks/use-confirm";
import { useAction } from "@/hooks/useAction";
import { useConnections } from "@/hooks/useAutomations";
import { isAllowed } from "@/lib/access";
import { automationService, type Automation, type Connection } from "@/services/automationService";
import { ConnectionDialog, SecretDialog } from "./ConnectionDialog";

/** The systems that receive webhooks, and which automations use them. */
export const ConnectionsCard = ({ automations }: { automations: Automation[] }) => {
  const { data: connections, loading, error, refresh } = useConnections();
  const { runAndConfirm, run } = useAction();
  const confirm = useConfirm();
  const [editing, setEditing] = useState<Connection | "new" | null>(null);
  const [secret, setSecret] = useState<string>();

  const usedBy = ({ id }: Connection) =>
    automations.filter(({ actions }) =>
      actions.some((action) => action.kind === "webhook" && action.connection_id === id),
    ).length;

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

  const handleNewSecret = async (connection: Connection) => {
    const agreed = await confirm({
      title: "Make a new signing secret?",
      description: `${connection.name} will refuse messages until you enter the new secret there, if it checks them.`,
      confirmText: "Make new secret",
    });
    if (!agreed) return;
    const messages = { success: "New secret made", failure: "Couldn't make a new secret" };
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
          Add connection
        </Button>
      }
    >
      {loading ? (
        <RowsSkeleton label="Loading connections" rows={2} />
      ) : !connections ? (
        <ErrorState compact message={error} onRetry={refresh} />
      ) : (
        <SimpleTable
          rows={connections}
          rowKey={({ id }) => id}
          emptyText="No connections yet. Add the system that has to receive your webhooks."
          columns={[
            { header: "Name", className: "font-medium", cell: ({ name }) => name },
            {
              header: "Address",
              cell: ({ url }) => <span className="block max-w-xs truncate text-muted-foreground">{url}</span>,
            },
            { header: "Key", cell: ({ auth_header_name }) => auth_header_name ?? "None" },
            {
              header: "Used by",
              cell: (connection) => {
                const count = usedBy(connection);
                return count ? `${count} automation${count === 1 ? "" : "s"}` : "Nothing yet";
              },
            },
            {
              header: "Actions",
              align: "right",
              cell: (connection) =>
                isAllowed(connection, "automation.manageConnection") && (
                  <div className="flex justify-end gap-1">
                    <IconButton label="Edit connection" icon={Pencil} onClick={() => setEditing(connection)} />
                    <IconButton
                      label="Make a new signing secret"
                      icon={KeyRound}
                      onClick={() => handleNewSecret(connection)}
                    />
                    <IconButton
                      label="Delete connection"
                      icon={Trash2}
                      danger
                      onClick={() => handleDelete(connection)}
                    />
                  </div>
                ),
            },
          ]}
        />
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
