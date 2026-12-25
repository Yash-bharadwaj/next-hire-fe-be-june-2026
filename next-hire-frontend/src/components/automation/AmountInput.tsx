import { OptionSelect } from "@/components/shared/OptionSelect";
import { Input } from "@/components/ui/input";
import type { TimeUnit, Wait } from "@/services/automationService";

const LABELS: Record<TimeUnit, string> = { minutes: "minutes", hours: "hours", days: "days" };

interface AmountInputProps {
  value: Wait;
  onChange: (value: Wait) => void;
  units: readonly TimeUnit[];
}

/** An amount of time, such as "3" "days". */
export const AmountInput = ({ value, onChange, units }: AmountInputProps) => (
  <div className="grid grid-cols-[5rem_minmax(0,1fr)] gap-2">
    <Input
      type="number"
      min={1}
      max={999}
      // An emptied field stays empty instead of turning into a zero.
      value={Number.isNaN(value.amount) ? "" : value.amount}
      onChange={(event) => onChange({ ...value, amount: event.target.valueAsNumber })}
      aria-label="How much time"
    />
    {units.length === 1 ? (
      <span className="self-center text-sm">{LABELS[units[0]]}</span>
    ) : (
      <OptionSelect
        value={value.unit}
        onChange={(unit) => onChange({ ...value, unit })}
        options={units.map((unit) => ({ value: unit, label: LABELS[unit] }))}
        aria-label="Minutes, hours or days"
      />
    )}
  </div>
);
