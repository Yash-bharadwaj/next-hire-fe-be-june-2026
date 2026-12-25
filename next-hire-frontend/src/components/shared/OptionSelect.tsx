import type { LucideIcon } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useTeamMembers } from "@/hooks/useTeamMembers";
import { formatPersonName } from "@/lib/format";

interface OptionSelectProps<T extends string> {
  /** Empty while nothing is chosen. */
  value: T | "";
  onChange: (value: T) => void;
  options: { value: T; label: string }[];
  placeholder?: string;
  disabled?: boolean;
  icon?: LucideIcon;
  className?: string;
  /** Only outside a `Field`, which already names it. */
  "aria-label"?: string;
}

/** A dropdown in a form, from a list of options. */
export const OptionSelect = <T extends string>({
  value,
  onChange,
  options,
  placeholder = "Select...",
  disabled,
  icon: Icon,
  className,
  "aria-label": label,
}: OptionSelectProps<T>) => (
  <Select
    value={value}
    // It also reports "" when the options change under a choice. Nobody chose that.
    onValueChange={(next) => next && onChange(next as T)}
    disabled={disabled}
  >
    <SelectTrigger aria-label={label} className={className}>
      {Icon && <Icon className="mr-1.5 size-4 shrink-0 text-muted-foreground/70" />}
      <SelectValue placeholder={placeholder} />
    </SelectTrigger>
    <SelectContent>
      {options.map((option) => (
        <SelectItem key={option.value} value={option.value}>
          {option.label}
        </SelectItem>
      ))}
    </SelectContent>
  </Select>
);

/** Chooses a recruiter of the team. */
export const TeamMemberSelect = (props: Omit<OptionSelectProps<string>, "options">) => {
  const members = useTeamMembers();
  return (
    <OptionSelect
      placeholder="Select recruiter"
      {...props}
      options={members.map((member) => ({ value: member.id, label: formatPersonName(member) || member.email }))}
    />
  );
};
