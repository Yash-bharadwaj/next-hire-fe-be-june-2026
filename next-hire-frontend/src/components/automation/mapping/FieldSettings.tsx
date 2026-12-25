import { Plus, Trash2 } from "lucide-react";
import { Field } from "@/components/shared/Field";
import { IconButton } from "@/components/shared/IconButton";
import { OptionSelect } from "@/components/shared/OptionSelect";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toOptions, type FieldInfo } from "@/lib/automations";
import { removeAt, replaceAt } from "@/lib/lists";
import type { TargetField } from "@/lib/mappings";
import type { Choice } from "@/services/automationService";
import type { MappedField } from "@/services/templateService";
import { DetailText } from "../DetailText";

const NOTHING = "nothing";
const MAX_WORDS = 100;

const YES_NO = [
  { value: "Yes", label: "Yes" },
  { value: "No", label: "No" },
];

/** What can be chosen for a field that doesn't take just any text. */
const choicesOf = ({ type, options }: TargetField) => options ?? (type === "yes_no" ? YES_NO : undefined);

interface OneOfProps {
  "aria-label": string;
  value: string;
  onChange: (value: string) => void;
  choices?: { value: string; label: string }[];
  placeholder?: string;
}

/** A menu when the values are known, otherwise a text. */
const OneOf = ({ choices, value, onChange, placeholder, ...named }: OneOfProps) => {
  if (!choices) {
    return (
      <Input
        value={value}
        onChange={({ target }) => onChange(target.value)}
        maxLength={300}
        placeholder={placeholder}
        {...named}
      />
    );
  }
  const isOther = value && !choices.some((choice) => choice.value === value);
  return (
    <OptionSelect
      value={value}
      onChange={onChange}
      options={isOther ? [...choices, { value, label: value }] : choices}
      placeholder={placeholder}
      {...named}
    />
  );
};

interface FieldSettingsProps {
  field: MappedField;
  target: TargetField;
  sources: FieldInfo[];
  changes: Choice[];
  isImport: boolean;
  /** What the source holds in the record that is looked at, by its path. */
  examples: Record<string, string>;
  onChange: (changes: Partial<MappedField>) => void;
}

/** How a value gets from one side to the other: its text, what is changed about it, and words to translate. */
export const FieldSettings = ({
  field,
  target,
  sources,
  changes,
  isImport,
  examples,
  onChange,
}: FieldSettingsProps) => {
  const { text, change, values = [], otherwise = "" } = field;
  const choices = choicesOf(target);
  // The words of the only field in it, when their schema or our app knows them.
  const source = sources.find(({ path }) => text.trim() === `{{${path}}}`);
  const known = source?.options?.map((option) => ({ value: option, label: option }));
  // The word that is looked at is the likeliest one to translate.
  const current = (source && examples[source.path]) ?? "";
  const nextWord = current.length <= 60 && !values.some(({ from }) => from === current) ? current : "";
  return (
    <div className="space-y-4 rounded-md border bg-surface/60 p-3">
      <DetailText
        label="What goes here"
        value={text}
        onChange={(next) => onChange({ text: next })}
        fields={sources}
        maxLength={isImport ? 5000 : 1000}
        hint="Details, a text of your own, or both together"
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Change it" hint={changes.find(({ key }) => key === change)?.description}>
          <OptionSelect
            value={change ?? NOTHING}
            onChange={(next) => onChange({ change: next === NOTHING ? undefined : next })}
            options={[{ value: NOTHING, label: "Leave it as it is" }, ...toOptions(changes)]}
          />
        </Field>
        <Field label="If it is empty" hint={!otherwise && target.usual ? `Then it is: ${target.usual}` : undefined}>
          {choices ? (
            <OptionSelect
              value={otherwise || NOTHING}
              onChange={(next) => onChange({ otherwise: next === NOTHING ? undefined : next })}
              options={[{ value: NOTHING, label: "Leave it empty" }, ...choices]}
            />
          ) : (
            <Input
              value={otherwise}
              onChange={({ target: input }) => onChange({ otherwise: input.value || undefined })}
              maxLength={1000}
              placeholder="Leave it empty"
            />
          )}
        </Field>
      </div>
      <div className="space-y-2">
        <p className="text-sm font-medium text-foreground/80">Translate words</p>
        {values.map((pair, index) => {
          const changePair = (next: Partial<typeof pair>) =>
            onChange({ values: replaceAt(values, index, { ...pair, ...next }) });
          return (
            <div key={index} className="flex items-center gap-2">
              <div className="grid min-w-0 flex-1 grid-cols-2 gap-2">
                <OneOf
                  aria-label={`Word ${index + 1}`}
                  value={pair.from}
                  onChange={(from) => changePair({ from })}
                  choices={known}
                  placeholder={isImport ? "Their word" : "Our word"}
                />
                <OneOf
                  aria-label={`Becomes ${index + 1}`}
                  value={pair.to}
                  onChange={(to) => changePair({ to })}
                  choices={choices}
                  placeholder="Becomes"
                />
              </div>
              <IconButton
                label="Remove word"
                icon={Trash2}
                danger
                onClick={() => onChange({ values: removeAt(values, index) })}
              />
            </div>
          );
        })}
        <Button
          variant="outline"
          size="sm"
          disabled={values.length >= MAX_WORDS}
          onClick={() => onChange({ values: [...values, { from: nextWord, to: "" }] })}
        >
          <Plus />
          Add a word
        </Button>
      </div>
    </div>
  );
};
