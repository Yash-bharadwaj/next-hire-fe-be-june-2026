import { useId } from "react";
import { Plus, Trash2 } from "lucide-react";
import { CheckField } from "@/components/shared/CheckField";
import { Field } from "@/components/shared/Field";
import { IconButton } from "@/components/shared/IconButton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { removeAt, replaceAt } from "@/lib/lists";
import type { CallAction, KeptDetail, WebhookAction } from "@/services/automationService";

const MAX_KEPT = 20;
/** Stands for everything that the receiver answered. */
const WHOLE = "*";

/** A name that no detail of this automation has yet. It never changes, so texts that use it keep working. */
const freeKey = (taken: string[]) => {
  let number = taken.length + 1;
  while (taken.includes(`detail_${number}`)) number += 1;
  return `detail_${number}`;
};

interface AnswerFieldsProps<Kind extends WebhookAction | CallAction> {
  action: Kind;
  onChange: (action: Kind) => void;
  /** Where the details of the answer are, when a test found them. */
  known?: string[];
  /** The names that other actions of the automation already keep. */
  takenKeys: string[];
}

/** Whether the next actions wait for the receiver's answer, and what they can use of it. */
export const AnswerFields = <Kind extends WebhookAction | CallAction>({
  action,
  onChange,
  takenKeys,
  known = [],
}: AnswerFieldsProps<Kind>) => {
  const listId = useId();
  const keep = action.keep ?? [];
  const setKeep = (next: KeptDetail[]) => onChange({ ...action, keep: next });
  const add = (label: string, path: string) => setKeep([...keep, { key: freeKey(takenKeys), label, path }]);
  return (
    <div className="space-y-3">
      <CheckField
        label="Wait for the answer before the next action"
        checked={!!action.awaits_answer}
        onChange={(isOn) =>
          onChange({ ...action, awaits_answer: isOn || undefined, keep: isOn ? action.keep : undefined })
        }
      />
      {action.awaits_answer && (
        <div className="space-y-3 rounded-lg border p-3">
          <p className="text-sm text-muted-foreground">
            Keep a part of the answer, such as a new employee number, and use it in the actions below. An AI agent below
            reads everything you keep here.
          </p>
          {keep.map((detail, index) => {
            const change = (changes: Partial<KeptDetail>) => setKeep(replaceAt(keep, index, { ...detail, ...changes }));
            return (
              <div key={detail.key} className="flex items-end gap-2">
                <div className="grid min-w-0 flex-1 gap-3 sm:grid-cols-2">
                  <Field label="Call it" required>
                    <Input
                      value={detail.label}
                      onChange={({ target }) => change({ label: target.value })}
                      maxLength={60}
                      placeholder="Employee number"
                    />
                  </Field>
                  <Field label="Where it is in the answer" required>
                    <Input
                      value={detail.path === WHOLE ? "Everything" : detail.path}
                      disabled={detail.path === WHOLE}
                      onChange={({ target }) => change({ path: target.value })}
                      maxLength={200}
                      placeholder={known[0] ?? "employee.id"}
                      list={known.length ? listId : undefined}
                      spellCheck={false}
                    />
                  </Field>
                </div>
                <IconButton
                  label="Remove detail"
                  icon={Trash2}
                  size="icon"
                  danger
                  onClick={() => setKeep(removeAt(keep, index))}
                />
              </div>
            );
          })}
          {known.length > 0 && (
            <datalist id={listId}>
              {known.map((path) => (
                <option key={path} value={path} />
              ))}
            </datalist>
          )}
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" disabled={keep.length >= MAX_KEPT} onClick={() => add("", "")}>
              <Plus />
              Keep a detail
            </Button>
            {!keep.some(({ path }) => path === WHOLE) && (
              <Button
                variant="outline"
                size="sm"
                disabled={keep.length >= MAX_KEPT}
                onClick={() => add("Whole answer", WHOLE)}
              >
                <Plus />
                Keep the whole answer
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
