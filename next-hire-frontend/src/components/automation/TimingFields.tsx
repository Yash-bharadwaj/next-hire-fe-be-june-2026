import { Field } from "@/components/shared/Field";
import { OptionSelect } from "@/components/shared/OptionSelect";
import type { Choice, TimedEvent, TimeUnit, Timing } from "@/services/automationService";
import { AmountInput } from "./AmountInput";

type When = "before" | "on" | "after";

interface TimingFieldsProps {
  time: TimedEvent;
  timing: Timing;
  /** Every unit there is. The event decides which of them fit. */
  allUnits: Choice<TimeUnit>[];
  onChange: (timing: Timing) => void;
}

/** When a timed event happens: "1 day" "before", or "for 3 days". */
export const TimingFields = ({ time, timing, allUnits, onChange }: TimingFieldsProps) => {
  const units = allUnits.filter(({ key }) => time.units.includes(key));
  if (time.kind === "silence") {
    return (
      <Field label="For how long" required hint="Starts counting for each record when you turn the event binding on.">
        <AmountInput value={timing} onChange={(wait) => onChange({ ...timing, ...wait })} units={units} />
      </Field>
    );
  }
  const when: When = timing.direction === "before" ? "before" : timing.amount === 0 ? "on" : "after";
  // Only a date without a time of day has a day of its own.
  const options: { value: When; label: string }[] = [
    { value: "before", label: "Before" },
    ...(time.units.length === 1 ? [{ value: "on" as const, label: "On the day itself" }] : []),
    { value: "after", label: "After" },
  ];
  const change = (next: When) =>
    onChange({
      ...timing,
      direction: next === "before" ? "before" : "after",
      amount: next === "on" ? 0 : timing.amount || 1,
    });
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Before or after" required>
        <OptionSelect value={when} onChange={change} options={options} />
      </Field>
      {when !== "on" && (
        <Field
          label="How much time"
          required
          hint={when === "before" ? "If there is less time left, it runs right away." : undefined}
        >
          <AmountInput value={timing} onChange={(wait) => onChange({ ...timing, ...wait })} units={units} />
        </Field>
      )}
    </div>
  );
};
