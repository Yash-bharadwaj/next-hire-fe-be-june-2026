import { useId, useState } from "react";
import { Combobox } from "@/components/ui/combobox";
import { Input } from "@/components/ui/input";
import { getPhoneCountries, toPhone, toPhoneEntry, type PhoneEntry } from "@/lib/phone";

interface PhoneInputProps {
  /** The whole number with its country code, such as "+91 98765 43210". */
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  placeholder?: string;
}

/** A phone number: the country code from a list, and the number beside it. */
export const PhoneInput = ({ value, onChange, disabled, placeholder = "Phone number" }: PhoneInputProps) => {
  const codeId = useId();
  // What is typed stays as it is typed; only the value is put in order.
  const [entry, setEntry] = useState(() => ({ ...toPhoneEntry(value), value }));
  if (entry.value !== value) setEntry({ ...toPhoneEntry(value), value });

  const change = (next: PhoneEntry) => {
    const phone = toPhone(next);
    setEntry({ ...next, value: phone });
    onChange(phone);
  };

  const changeNumber = (number: string) => {
    // A pasted number can bring its own country code.
    const own = number.trim().startsWith("+") ? toPhoneEntry(number) : undefined;
    change(own?.country ? own : { ...entry, number });
  };

  const countries = getPhoneCountries();
  return (
    <div className="flex gap-2">
      <Combobox
        id={codeId}
        aria-label="Country code"
        options={countries}
        maxResults={countries.length}
        value={entry.country}
        onChange={(country) => change({ ...entry, country })}
        placeholder="Code"
        searchPlaceholder="Search country or code..."
        emptyText="No country found."
        disabled={disabled}
        className="w-28 shrink-0 px-3"
        listClassName="w-80"
        align="start"
      />
      <Input
        type="tel"
        value={entry.number}
        onChange={(event) => changeNumber(event.target.value)}
        disabled={disabled}
        placeholder={placeholder}
      />
    </div>
  );
};
