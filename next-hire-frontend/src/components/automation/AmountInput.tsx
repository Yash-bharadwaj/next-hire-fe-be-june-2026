import { OptionSelect } from "@/components/shared/OptionSelect";
import { Input } from "@/components/ui/input";
import { toOptions } from "@/lib/automations";
import type { Choice, TimeUnit, Wait } from "@/services/automationService";

interface AmountInputProps {
  value: Wait;
  onChange: (value: Wait) => void;
  /** The ones to choose from. */
  units: Choice<TimeUnit>[];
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
      <span className="self-center text-sm">{units[0].label}</span>
    ) : (
      <OptionSelect
        value={value.unit}
        onChange={(unit) => onChange({ ...value, unit })}
        options={toOptions(units)}
        aria-label="Minutes, hours or days"
      />
    )}
  </div>
);
