import { useState } from "react";
import { ExternalLink } from "lucide-react";
import { IntegrationTitle } from "@/components/automation/integrations/IntegrationIcon";
import { Field } from "@/components/shared/Field";
import { FormDialog } from "@/components/shared/FormDialog";
import { PasswordInput } from "@/components/shared/IconInput";
import { useAction } from "@/hooks/useAction";
import { aiService, type AiFeature, type AiProvider } from "@/services/aiService";

interface KeyDialogProps {
  provider: AiProvider;
  onDone: () => Promise<void>;
  onClose: () => void;
}

const titleFor = ({ key, name, source }: AiProvider, verb?: string) => (
  <IntegrationTitle integration={{ key, icon: "sparkles", tone: "blue" }}>
    {verb ?? (source === "own" ? "Replace" : "Add")} {name} Key
  </IntegrationTitle>
);

const PasswordField = ({ value, onChange }: { value: string; onChange: (value: string) => void }) => (
  <Field label="Your Password" required hint="The one you sign in with, so that nobody else can change this.">
    <PasswordInput
      value={value}
      onChange={({ target }) => onChange(target.value)}
      autoComplete="current-password"
      placeholder="Enter your password"
    />
  </Field>
);

/** Adds the company's key for a provider, or puts another one in its place. */
export const KeyDialog = ({ provider, onDone, onClose, onAdded }: KeyDialogProps & { onAdded: () => void }) => {
  const [key, setKey] = useState("");
  const [password, setPassword] = useState("");
  const { busy, runAndConfirm } = useAction();
  const { name, key_page } = provider;

  const handleSave = async () => {
    const isSaved = await runAndConfirm(() => aiService.saveKey(provider.key, key, password), {
      success: `${name} is connected`,
      failure: "Couldn't save the key",
    });
    if (!isSaved) return;
    const isNew = provider.source !== "own";
    await onDone();
    if (isNew) onAdded();
    else onClose();
  };

  return (
    <FormDialog
      title={titleFor(provider)}
      description={`${name} bills your company for what is used with this key.`}
      confirmText={busy ? "Checking" : "Check and Save"}
      disabled={!key.trim() || !password}
      busy={busy}
      onConfirm={handleSave}
      onClose={onClose}
    >
      <Field
        label="API Key"
        required
        labelAction={
          <a
            href={key_page}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
          >
            Get a Key
            <ExternalLink className="size-3" aria-hidden />
          </a>
        }
        hint="It is stored encrypted, and nobody can read it again here."
      >
        <PasswordInput
          value={key}
          onChange={({ target }) => setKey(target.value)}
          autoComplete="off"
          spellCheck={false}
          placeholder="Paste the key"
        />
      </Field>
      <PasswordField value={password} onChange={setPassword} />
    </FormDialog>
  );
};

/** Asks before a key is removed, and says what stops working then. */
export const RemoveKeyDialog = ({
  provider,
  features,
  onDone,
  onClose,
}: KeyDialogProps & { features: AiFeature[] }) => {
  const [password, setPassword] = useState("");
  const { busy, runAndConfirm } = useAction();
  const stops = features.filter(({ is_on, model }) => is_on && model?.provider === provider.key);

  const handleRemove = async () => {
    const isRemoved = await runAndConfirm(() => aiService.removeKey(provider.key, password), {
      success: "Key removed",
      failure: "Couldn't remove the key",
    });
    if (!isRemoved) return;
    await onDone();
    onClose();
  };

  return (
    <FormDialog
      title={titleFor(provider, "Remove")}
      description={
        stops.length > 0
          ? `This stops until you choose another model: ${stops.map(({ label }) => label).join(", ")}.`
          : "Nothing uses this key right now."
      }
      confirmText="Remove Key"
      disabled={!password}
      busy={busy}
      onConfirm={handleRemove}
      onClose={onClose}
    >
      <PasswordField value={password} onChange={setPassword} />
    </FormDialog>
  );
};
