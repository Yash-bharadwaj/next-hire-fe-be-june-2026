import { useState, type ReactNode } from "react";
import { SlidersHorizontal, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { RemovableChip } from "@/components/shared/RemovableChip";
import { SearchInput } from "@/components/shared/SearchInput";
import { cn } from "@/lib/utils";

/** The value of a filter that is not in use. */
export const ALL = "all";

export interface Option {
  value: string;
  label: string;
}

interface FilterSelectProps {
  /** What it filters by, for example "Status". */
  label: string;
  /** The first choice, for example "All statuses". Leave out when one must be chosen, as in sorting. */
  allLabel?: string;
  value: string;
  onChange: (value: string) => void;
  options: Option[];
  disabled?: boolean;
  /** Sets the width. */
  className?: string;
}

/** A dropdown that narrows or sorts a list. */
export const FilterSelect = ({ label, allLabel, value, onChange, options, disabled, className }: FilterSelectProps) => (
  <Select value={value} onValueChange={onChange} disabled={disabled}>
    <SelectTrigger aria-label={label} className={cn("w-full sm:w-44", className)}>
      <SelectValue />
    </SelectTrigger>
    <SelectContent>
      {allLabel && <SelectItem value={ALL}>{allLabel}</SelectItem>}
      {options.map((option) => (
        <SelectItem key={option.value} value={option.value}>
          {option.label}
        </SelectItem>
      ))}
    </SelectContent>
  </Select>
);

interface TextFilter {
  type: "text";
  label: string;
  icon?: LucideIcon;
  placeholder?: string;
  value: string;
  onChange: (value: string) => void;
}

type FilterField = (FilterSelectProps & { type?: "select" }) | TextFilter;

const TYPING_DELAY_MS = 300;
/** On a phone, more filters than this start folded so that the list stays in view. */
const MAX_UNFOLDED = 1;

interface FilterBarProps {
  search?: { value: string; onChange: (value: string) => void; placeholder: string };
  filters?: FilterField[];
  onClear?: () => void;
  /** Sorting, refresh and other controls after the filters. */
  children?: ReactNode;
}

/** The search and filters above a list. Filters in use appear below as chips. */
export const FilterBar = ({ search, filters = [], onClear, children }: FilterBarProps) => {
  const [unfolded, setUnfolded] = useState(false);
  const canFold = filters.length > MAX_UNFOLDED;
  const folded = canFold && !unfolded && "max-sm:hidden";
  const chips = filters.flatMap((filter) => {
    if (filter.type === "text") {
      return filter.value ? [{ label: `${filter.label}: ${filter.value}`, remove: () => filter.onChange("") }] : [];
    }
    if (!filter.allLabel || filter.value === ALL) return [];
    const chosen = filter.options.find((option) => option.value === filter.value);
    return [{ label: `${filter.label}: ${chosen?.label ?? filter.value}`, remove: () => filter.onChange(ALL) }];
  });

  return (
    <Card>
      <CardContent className="space-y-3 p-4">
        <div className="flex flex-wrap items-center gap-3">
          {search && (
            <SearchInput {...search} delay={TYPING_DELAY_MS} className="min-w-40 flex-1 sm:min-w-52 sm:basis-64" />
          )}
          {canFold && (
            <Button
              variant="outline"
              className="sm:hidden"
              aria-expanded={unfolded}
              onClick={() => setUnfolded(!unfolded)}
            >
              <SlidersHorizontal />
              Filters
            </Button>
          )}
          {filters.map((filter) =>
            filter.type === "text" ? (
              <SearchInput
                key={filter.label}
                icon={filter.icon}
                label={filter.label}
                placeholder={filter.placeholder ?? filter.label}
                value={filter.value}
                onChange={filter.onChange}
                delay={TYPING_DELAY_MS}
                className={cn("w-full sm:w-48", folded)}
              />
            ) : (
              <FilterSelect key={filter.label} {...filter} className={cn(filter.className, folded)} />
            ),
          )}
          {children}
        </div>
        {chips.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            {chips.map((chip) => (
              <RemovableChip key={chip.label} label={chip.label} onRemove={chip.remove} />
            ))}
            {onClear && (
              <Button variant="link" size="sm" className="h-auto px-1 py-0" onClick={onClear}>
                Clear all
              </Button>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
};
