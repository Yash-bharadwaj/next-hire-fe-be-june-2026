import { useState } from "react";
import { Copy } from "lucide-react";
import { toast } from "sonner";
import { Banner } from "@/components/shared/Banner";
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
import type { SignIn } from "@/services/connectionTypes";
import { SignInFields } from "./integrations/SignInFields";
import { emptySignIn, isSignInComplete } from "./integrations/signIns";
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
  /** What it connects to, with the steps to get its address. Left out: any system that takes webhooks. */
  integration?: Integration;
  /** Left out for a new one. */
  connection?: Connection;
  onSaved: (connection: Connection) => void;
  onClose: () => void;
}

/** Where webhooks go: a name, an address, and a key when the receiver wants one. */
export const ConnectionDialog = ({ integration, connection, onSaved, onClose }: ConnectionDialogProps) => {
  const [name, setName] = useState(connection?.name ?? integration?.name ?? "");
  const [url, setUrl] = useState(connection?.url ?? integration?.address?.fixed ?? "");
  const only = integration?.sign_in;
  const [signIn, setSignIn] = useState<SignIn>(connection?.sign_in ?? emptySignIn(only?.type ?? "none"));
  const [secret, setSecret] = useState("");
  const [created, setCreated] = useState<{ connection: Connection; secret: string }>();
  const { busy, run } = useAction();
  const isStored = !!connection?.has_secret && connection.sign_in?.type === signIn.type;

  const handleSave = async () => {
    const input = {
      ...(integration && !connection && { integration: integration.key }),
      name: name.trim(),
      url: url.trim(),
      sign_in: signIn,
      ...(secret.trim() && { secret: secret.trim() }),
    };
    const messages = { success: "Connection saved", failure: "Couldn't save the connection" };
    if (connection) {
      const saved = await run(() => automationService.updateConnection(connection.id, input), messages);
      if (saved) onSaved(saved);
      return;
    }
    const made = await run(() => automationService.createConnection(input), messages);
    if (!made) return;
    if ((integration && !integration.checks_signature) || !made.connection.takes_events) onSaved(made.connection);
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
      disabled={!name.trim() || !url.trim() || !isSignInComplete(signIn, secret, isStored)}
      busy={busy}
      onConfirm={handleSave}
      onClose={onClose}
    >
      {integration && !connection && <StepList steps={integration.steps} />}
      <Field label="Name" required>
        <Input
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder={integration?.name ?? "Zapier"}
          maxLength={120}
        />
      </Field>
      {!integration?.address?.fixed && (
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
      )}
      <SignInFields
        value={signIn}
        onChange={setSignIn}
        secret={secret}
        onSecret={setSecret}
        isStored={isStored}
        only={only}
      />
    </FormDialog>
  );
};
