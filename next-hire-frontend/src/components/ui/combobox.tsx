import { Spinner } from "@/components/ui/spinner";
import * as React from "react";
import { Check, ChevronsUpDown } from "lucide-react";

import { useFieldProps } from "@/components/ui/field-context";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

export interface ComboboxOption {
  value: string;
  label: string;
}

interface ComboboxProps {
  options: ComboboxOption[];
  value?: string;
  onChange: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  disabled?: boolean;
  loading?: boolean;
  /** For a list that the server searches: it is told what is typed, and gives back other `options`. */
  onSearch?: (text: string) => void;
  /** The name of `value` when it is not among the `options` right now. */
  selectedLabel?: string;
  className?: string;
  id?: string;
  maxResults?: number;
  /** For a list that is wider than its button. */
  listClassName?: string;
  /** The side of the button that the list starts from. */
  align?: "start" | "end";
  /** After the list closes. Prevent the default to put the focus somewhere else than on the button. */
  onCloseAutoFocus?: (event: Event) => void;
  /** Only when it isn't the control of a `Field`, which already names it. */
  "aria-label"?: string;
}

// A searchable single-select dropdown built on cmdk + Popover. Filtering is
// done manually (with a result cap) instead of cmdk's built-in filter so it
// stays responsive on lists with thousands of options (e.g. cities).
export function Combobox({
  options,
  value,
  onChange,
  placeholder = "Select...",
  searchPlaceholder = "Search...",
  emptyText = "No results found.",
  disabled,
  loading,
  onSearch,
  selectedLabel,
  className,
  id,
  maxResults = 150,
  listClassName,
  align,
  onCloseAutoFocus,
  "aria-label": label,
}: ComboboxProps) {
  const field = useFieldProps(id);
  const [open, setOpen] = React.useState(false);
  const [search, setSearch] = React.useState("");

  const selected = React.useMemo(
    () =>
      options.find((o) => o.value === value) ?? (value && selectedLabel ? { value, label: selectedLabel } : undefined),
    [options, value, selectedLabel],
  );
  const changeSearch = (text: string) => {
    setSearch(text);
    onSearch?.(text);
  };

  const filtered = React.useMemo(() => {
    if (!search.trim() || onSearch) return options.slice(0, maxResults);
    const q = search.trim().toLowerCase();
    // Without the colon that someone wouldn't type, "candidate email" finds "Candidate: Email".
    const words = q.split(/[^\p{L}\p{M}\p{N}@.+#]+/u).filter(Boolean);
    // What starts with the text comes first: "India" before "British Indian Ocean Territory".
    const [starting, others, byWord]: ComboboxOption[][] = [[], [], []];
    for (const option of options) {
      const label = option.label.toLowerCase();
      const at = label.indexOf(q);
      if (at === 0) starting.push(option);
      else if (at > 0 && others.length < maxResults) others.push(option);
      else if (
        at < 0 &&
        byWord.length < maxResults &&
        words.length > 0 &&
        words.every((word) => label.includes(word))
      ) {
        byWord.push(option);
      }
      if (starting.length >= maxResults) break;
    }
    return [...starting, ...others, ...byWord].slice(0, maxResults);
  }, [options, search, onSearch, maxResults]);

  return (
    <Popover
      modal
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) changeSearch("");
      }}
    >
      <PopoverTrigger asChild>
        <Button
          {...field}
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-label={label}
          disabled={disabled}
          className={cn(
            "w-full justify-between font-normal aria-[invalid=true]:border-red-500",
            !selected && "text-muted-foreground",
            className,
          )}
        >
          <span className="truncate">{selected ? selected.label : placeholder}</span>
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        className={cn("p-0", listClassName)}
        style={listClassName ? undefined : { width: "var(--radix-popover-trigger-width)" }}
        align={align ?? (listClassName ? "end" : "start")}
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <Command shouldFilter={false}>
          <CommandInput placeholder={searchPlaceholder} value={search} onValueChange={changeSearch} />
          <CommandList>
            {loading ? (
              <div className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground">
                <Spinner className="text-primary" />
                Loading...
              </div>
            ) : (
              <>
                <CommandEmpty>{emptyText}</CommandEmpty>
                <CommandGroup>
                  {filtered.map((option) => (
                    <CommandItem
                      key={option.value}
                      value={option.value}
                      onSelect={() => {
                        onChange(option.value);
                        changeSearch("");
                        setOpen(false);
                      }}
                    >
                      <Check className={cn("mr-2 h-4 w-4", value === option.value ? "opacity-100" : "opacity-0")} />
                      <span className="truncate">{option.label}</span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              </>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
