import { useState } from "react";
import { Field } from "@/components/shared/Field";
import { FormDialog } from "@/components/shared/FormDialog";
import { Combobox } from "@/components/ui/combobox";
import { useAction } from "@/hooks/useAction";
import { costOfAll, modelOptions, NO_BACKUP } from "@/lib/ai";
import { aiService, type AiFeature, type AiManagement } from "@/services/aiService";

/** Can't be the name of a model either. */
const DEFAULT = "default";

interface DefaultsDialogProps {
  features: AiFeature[];
  manage: AiManagement;
  onDone: () => Promise<void>;
  onClose: () => void;
}

/**
 * The model that does everything, the one that stands in for it, and the uses
 * that have a model of their own. Opens by itself after a key was added.
 */
export const DefaultsDialog = ({ features, manage, onDone, onClose }: DefaultsDialogProps) => {
  const { busy, runAndConfirm } = useAction();
  const { choices, models, providers, suggested } = manage;
  const start = manage.defaults ?? suggested;
  const texts = features.filter(({ kind }) => kind === "text");
  const search = features.find(({ kind }) => kind === "search")!;
  const choiceOf = (key: string) => choices.find((one) => one.key === key)!;

  const [model, setModel] = useState(start.model ?? "");
  const [backup, setBackup] = useState(start.backup ?? NO_BACKUP);
  const [searchModel, setSearchModel] = useState(search.model?.id ?? suggested.search_model ?? "");
  const [exceptions, setExceptions] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      texts.flatMap(({ key, model: own }) => (choiceOf(key).is_exception && own ? [[key, own.id]] : [])),
    ),
  );

  const options = modelOptions(costOfAll(texts.map(({ key }) => choiceOf(key))), models, providers, [
    start.model,
    start.backup,
  ]);
  const searchOptions = modelOptions(choiceOf(search.key), models, providers, [search.model?.id ?? null]);
  const canSearch = providers.filter(({ can_search }) => can_search).map(({ name }) => name);

  const handleSave = async () => {
    const input = {
      model,
      backup: backup === NO_BACKUP ? null : backup,
      exceptions,
      search_model: searchModel && searchModel !== search.model?.id ? searchModel : null,
    };
    const isSaved = await runAndConfirm(() => aiService.saveDefaults(input), {
      success: "Changes saved",
      failure: "Couldn't save the changes",
    });
    if (!isSaved) return;
    await onDone();
    onClose();
  };

  const choose = (key: string, value: string) =>
    setExceptions(({ [key]: _before, ...others }) => (value === DEFAULT ? others : { ...others, [key]: value }));

  return (
    <FormDialog
      title="Default Models"
      description="One model does all the work with texts. The backup is only asked when it can't answer."
      confirmText="Save"
      disabled={!model}
      busy={busy}
      size="lg"
      onConfirm={handleSave}
      onClose={onClose}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Default Model" required hint="The amount is an estimate for 1,000 of each use.">
          <Combobox
            value={model}
            onChange={(next) => {
              setModel(next);
              if (next === backup) setBackup(NO_BACKUP);
            }}
            options={options}
            placeholder="Choose a model"
          />
        </Field>
        <Field label="Backup Model" hint="Best from another provider, if you have two keys.">
          <Combobox
            value={backup}
            onChange={setBackup}
            options={[{ value: NO_BACKUP, label: "No backup" }, ...options.filter(({ value }) => value !== model)]}
          />
        </Field>
      </div>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium text-foreground/80">Exceptions</legend>
        <p className="text-xs text-muted-foreground">
          Every use has the default model, unless you choose another one for it here.
        </p>
        <ul className="divide-y divide-border rounded-lg border border-border">
          {texts.map(({ key, label, model: own }) => (
            <li key={key} className="grid items-center gap-2 px-3 py-2 sm:grid-cols-2">
              <span className="text-sm">{label}</span>
              <Combobox
                aria-label={`Model for ${label}`}
                value={exceptions[key] ?? DEFAULT}
                onChange={(value) => choose(key, value)}
                options={[
                  { value: DEFAULT, label: "Default model" },
                  ...modelOptions(choiceOf(key), models, providers, [exceptions[key] ? (own?.id ?? null) : null]),
                ]}
              />
            </li>
          ))}
          <li className="grid items-center gap-2 px-3 py-2 sm:grid-cols-2">
            <span className="text-sm">
              {search.label}
              <span className="block text-xs text-muted-foreground">Needs a model of its own kind</span>
            </span>
            {searchOptions.length > 0 ? (
              <Combobox
                aria-label={`Model for ${search.label}`}
                value={searchModel}
                onChange={setSearchModel}
                options={searchOptions}
                placeholder="Choose a model"
              />
            ) : (
              <span className="text-xs text-muted-foreground">Add a key of {canSearch.join(" or ")} for this.</span>
            )}
          </li>
        </ul>
      </fieldset>
    </FormDialog>
  );
};
