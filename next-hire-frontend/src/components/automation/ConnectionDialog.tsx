import { useState } from "react";
import { Copy } from "lucide-react";
import { toast } from "sonner";
import { Banner } from "@/components/shared/Banner";
import { CheckField } from "@/components/shared/CheckField";
import { Field } from "@/components/shared/Field";
import { FormDialog } from "@/components/shared/FormDialog";
import { IconButton } from "@/components/shared/IconButton";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useAction } from "@/hooks/useAction";
import { automationService, type Connection } from "@/services/automationService";
import type { Integration } from "@/services/integrationService";
import { StepList } from "./integrations/StepList";

/** Shows the signing secret, which can't be read again later. */
export const SecretDialog = ({ secret, onClose }: { secret: string; onClose: () => void }) => {
  const handleCopy = async () => {
    await navigator.clipboard.writeText(secret);
    toast.success("Secret copied");
  };
  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Copy the signing secret</DialogTitle>
          <DialogDescription>
            The receiver can use it to check that a message really comes from you. Zapier and Make work without it.
          </DialogDescription>
        </DialogHeader>
        <Field label="Signing secret">
          <div className="flex gap-2">
            <Input readOnly value={secret} aria-label="Signing secret" onFocus={(event) => event.target.select()} />
            <IconButton label="Copy" icon={Copy} variant="outline" size="icon" onClick={handleCopy} />
          </div>
        </Field>
        <Banner tone="warning">It is shown only now. If you lose it, make a new one for this connection.</Banner>
        <DialogFooter>
          <Button onClick={onClose}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

interface ConnectionDialogProps {
  /** What it connects to, with the steps to get its address. Left out: any system. */
  integration?: Integration;
  /** Left out for a new one. */
  connection?: Connection;
  onSaved: (connection: Connection) => void;
  onClose: () => void;
}

/** Where webhooks go: a name, an address, and a key when the receiver wants one. */
export const ConnectionDialog = ({ integration, connection, onSaved, onClose }: ConnectionDialogProps) => {
  const [name, setName] = useState(connection?.name ?? integration?.name ?? "");
  const [url, setUrl] = useState(connection?.url ?? "");
  const [hasKey, setHasKey] = useState(connection?.has_auth_header ?? false);
  const [header, setHeader] = useState(connection?.auth_header_name ?? "Authorization");
  const [key, setKey] = useState("");
  const [created, setCreated] = useState<{ connection: Connection; secret: string }>();
  const { busy, run } = useAction();

  const handleSave = async () => {
    const input = {
      ...(integration && !connection && { integration: integration.key }),
      name: name.trim(),
      url: url.trim(),
      ...(hasKey
        ? { auth_header_name: header.trim(), auth_header_value: key }
        : connection?.has_auth_header && { auth_header_name: null }),
    };
    const messages = { success: "Connection saved", failure: "Couldn't save the connection" };
    if (connection) {
      const saved = await run(() => automationService.updateConnection(connection.id, input), messages);
      if (saved) onSaved(saved);
      return;
    }
    const made = await run(() => automationService.createConnection(input), messages);
    if (!made) return;
    if (integration && !integration.checks_signature) onSaved(made.connection);
    else setCreated({ connection: made.connection, secret: made.signing_secret });
  };

  if (created) return <SecretDialog secret={created.secret} onClose={() => onSaved(created.connection)} />;

  return (
    <FormDialog
      title={connection ? `Edit ${connection.name}` : integration ? `Connect ${integration.name}` : "New connection"}
      description={
        integration?.description ??
        "The system that receives your webhooks, such as Zapier, Make, n8n or your own server."
      }
      confirmText={connection ? "Save" : integration ? "Connect" : "Add connection"}
      disabled={!name.trim() || !url.trim() || (hasKey && (!header.trim() || (!key && !connection?.has_auth_header)))}
      busy={busy}
      onConfirm={handleSave}
      onClose={onClose}
    >
      {integration && !connection && <StepList steps={integration.steps} />}
      <Field label="Name" required>
        <Input value={name} onChange={(event) => setName(event.target.value)} placeholder="Zapier" maxLength={120} />
      </Field>
      <Field
        label={integration?.address?.label ?? "Webhook address"}
        required
        hint="Copy it from the receiving system. It starts with https://"
      >
        <Input
          value={url}
          onChange={(event) => setUrl(event.target.value)}
          placeholder={integration?.address?.placeholder ?? "https://hooks.zapier.com/hooks/catch/…"}
          inputMode="url"
          autoComplete="off"
        />
      </Field>
      <CheckField label="The receiver asks for a key" checked={hasKey} onChange={setHasKey} />
      {hasKey && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Header" required>
            <Input value={header} onChange={(event) => setHeader(event.target.value)} autoComplete="off" />
          </Field>
          <Field
            label="Key"
            required={!connection?.has_auth_header}
            hint={connection?.has_auth_header ? "Leave empty to keep the current key" : "Kept encrypted"}
          >
            <Input
              type="password"
              value={key}
              onChange={(event) => setKey(event.target.value)}
              placeholder="Bearer …"
              autoComplete="new-password"
            />
          </Field>
        </div>
      )}
    </FormDialog>
  );
};
