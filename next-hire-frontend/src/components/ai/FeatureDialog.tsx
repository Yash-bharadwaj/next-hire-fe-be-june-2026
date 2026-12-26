import { useState } from "react";
import { toast } from "sonner";
import { CheckField } from "@/components/shared/CheckField";
import { Field } from "@/components/shared/Field";
import { FormDialog } from "@/components/shared/FormDialog";
import { Combobox } from "@/components/ui/combobox";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useAction } from "@/hooks/useAction";
import { limitText, modelOptions, readLimit } from "@/lib/ai";
import { aiService, type AiChoice, type AiFeature, type AiManagement } from "@/services/aiService";

/** Can't be the name of a model. */
const NO_BACKUP = "none";

interface FeatureDialogProps {
  feature: AiFeature;
  choice: AiChoice;
  manage: AiManagement;
  onDone: () => Promise<void>;
  onClose: () => void;
}

/** Which model does one kind of work, and how much of it. */
export const FeatureDialog = ({ feature, choice, manage, onDone, onClose }: FeatureDialogProps) => {
  const { busy, runAndConfirm } = useAction();
  const [isOn, setIsOn] = useState(feature.is_on);
  const [model, setModel] = useState(feature.model?.id ?? "");
  const [backup, setBackup] = useState(choice.backup?.id ?? NO_BACKUP);
  const [others, setOthers] = useState(choice.others);
  const [longest, setLongest] = useState(String(choice.longest_answer));
  const [tokens, setTokens] = useState(limitText(choice.month_tokens));
  const [cost, setCost] = useState(limitText(choice.month_cost));

  const { models, providers, longest_answer } = manage;
  const options = modelOptions(choice, models, providers, [feature.model?.id ?? null, choice.backup?.id ?? null]);
  const isText = feature.kind === "text";
  const progress = manage.search_data;

  const handleSave = async () => {
    const month_tokens = readLimit(tokens, true);
    const month_cost = readLimit(cost, false);
    const longestAnswer = Number(longest);
    if (month_tokens === undefined) return toast.error("Enter a whole number of tokens, or nothing for no limit");
    if (month_cost === undefined) return toast.error("Enter an amount in dollars, or nothing for no limit");
    if (isText && !(longestAnswer >= longest_answer.least && longestAnswer <= longest_answer.most)) {
      return toast.error(`An answer can have ${longest_answer.least} to ${longest_answer.most} tokens`);
    }
    const input = {
      is_on: isOn,
      model,
      backup: backup === NO_BACKUP ? null : backup,
      longest_answer: longestAnswer,
      month_tokens,
      month_cost,
      others,
    };
    const isSaved = await runAndConfirm(() => aiService.saveChoice(feature.key, input), {
      success: "Changes saved",
      failure: "Couldn't save the changes",
    });
    if (!isSaved) return;
    await onDone();
    onClose();
  };

  return (
    <FormDialog
      title={feature.label}
      description={feature.description}
      confirmText="Save"
      disabled={!model}
      busy={busy}
      size="lg"
      onConfirm={handleSave}
      onClose={onClose}
    >
      <label className="flex items-center justify-between gap-3 rounded-lg border border-border p-3 text-sm">
        <span>
          <span className="block font-medium">Use AI for This</span>
          <span className="text-xs text-muted-foreground">Off means that nothing is sent to an AI.</span>
        </span>
        <Switch checked={isOn} onCheckedChange={setIsOn} aria-label="Use AI for This" />
      </label>
      <Field
        label="Model"
        required
        hint={
          isText
            ? `The amount is an estimate for 1,000 ${choice.unit}.`
            : `The amount is for 1,000 candidates. Another model has to read all ${progress?.total ?? ""} of them first.`
        }
      >
        <Combobox value={model} onChange={setModel} options={options} placeholder="Choose a model" />
      </Field>
      {choice.may_have_backup && (
        <Field label="Backup Model" hint="Only asked when the first one can't answer.">
          <Combobox
            value={backup}
            onChange={setBackup}
            options={[{ value: NO_BACKUP, label: "No backup" }, ...options.filter(({ value }) => value !== model)]}
          />
        </Field>
      )}
      {feature.key === "agents" && options.length > 1 && (
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium text-foreground/80">Models to Choose for an Agent</legend>
          <p className="text-xs text-muted-foreground">
            Whoever creates an agent can choose one of these for it instead of the usual one.
          </p>
          <div className="max-h-48 space-y-2 overflow-y-auto rounded-lg border border-border p-3">
            {options
              .filter(({ value }) => value !== model)
              .map(({ value, label }) => (
                <CheckField
                  key={value}
                  label={label}
                  checked={others.includes(value)}
                  onChange={(isAllowed) =>
                    setOthers((known) => (isAllowed ? [...known, value] : known.filter((one) => one !== value)))
                  }
                />
              ))}
          </div>
        </fieldset>
      )}
      <div className="grid gap-4 sm:grid-cols-3">
        {isText && (
          <Field label="Longest Answer (Tokens)">
            <Input
              type="number"
              min={longest_answer.least}
              max={longest_answer.most}
              value={longest}
              onChange={({ target }) => setLongest(target.value)}
            />
          </Field>
        )}
        <Field label="Tokens per Month">
          <Input
            type="number"
            min={0}
            value={tokens}
            onChange={({ target }) => setTokens(target.value)}
            placeholder="No limit"
          />
        </Field>
        <Field label="Cost per Month ($)">
          <Input
            type="number"
            min={0}
            step="any"
            value={cost}
            onChange={({ target }) => setCost(target.value)}
            placeholder="No limit"
          />
        </Field>
      </div>
    </FormDialog>
  );
};
