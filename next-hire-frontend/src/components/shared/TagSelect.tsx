import { useMemo, useState } from "react";
import { Check, ChevronsUpDown, Plus } from "lucide-react";
import { RemovableChip } from "@/components/shared/RemovableChip";
import { Button } from "@/components/ui/button";
import { Command, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { useFieldProps } from "@/components/ui/field-context";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { findOptions } from "@/lib/findOptions";
import type { Tone } from "@/lib/status";
import { addTags, hasTag, isSameTag, withoutTags } from "@/lib/tags";
import { cn } from "@/lib/utils";

const MOST_FOUND = 50;

interface TagSelectProps {
  value: string[];
  onChange: (value: string[]) => void;
  groups: { label: string; options: string[] }[];
  placeholder: string;
  searchPlaceholder: string;
  tone?: Tone;
  /** What stands beside an option, such as where it is used already. */
  noteFor?: (option: string) => string | undefined;
}

/** Several words from a list, such as skills. It stays open while choosing, and takes words that aren't in it. */
export const TagSelect = ({
  value,
  onChange,
  groups,
  placeholder,
  searchPlaceholder,
  tone,
  noteFor,
}: TagSelectProps) => {
  const field = useFieldProps();
  const [isOpen, setIsOpen] = useState(false);
  const [typed, setTyped] = useState("");

  const options = useMemo(() => groups.flatMap((group) => group.options), [groups]);
  const own = withoutTags(value, options);
  const text = typed.trim();
  const shown = text
    ? [
        {
          label: undefined,
          options: findOptions(
            [...own, ...options].map((label) => ({ label })),
            text,
            MOST_FOUND,
          ).map(({ label }) => label),
        },
      ]
    : [{ label: "Added by You", options: own }, ...groups];

  // After each choice the search is empty again, ready for the next word.
  const toggle = (option: string) => {
    onChange(hasTag(value, option) ? withoutTags(value, [option]) : [...value, option]);
    setTyped("");
  };

  const addTyped = () => {
    // A word that is in the list after all is written as it is there.
    const words = addTags([], typed).map((word) => options.find((option) => isSameTag(option, word)) ?? word);
    onChange(addTags(value, words.join(",")));
    setTyped("");
  };

  return (
    <div className="space-y-3">
      <Popover
        modal
        open={isOpen}
        onOpenChange={(next) => {
          setIsOpen(next);
          if (!next) setTyped("");
        }}
      >
        <PopoverTrigger asChild>
          <Button
            {...field}
            type="button"
            variant="outline"
            role="combobox"
            aria-expanded={isOpen}
            className={cn("w-full justify-between font-normal", !value.length && "text-muted-foreground")}
          >
            {value.length ? `${value.length} chosen` : placeholder}
            <ChevronsUpDown className="opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0" align="start">
          <Command shouldFilter={false}>
            <CommandInput placeholder={searchPlaceholder} value={typed} onValueChange={setTyped} />
            {/* A click in the list leaves the cursor in the search. */}
            <CommandList onMouseDown={(event) => event.preventDefault()}>
              {shown.map(
                (group) =>
                  group.options.length > 0 && (
                    <CommandGroup key={group.label ?? "found"} heading={group.label}>
                      {group.options.map((option) => (
                        <CommandItem key={option} value={option} onSelect={() => toggle(option)}>
                          <Check className={cn("mr-2 size-4", !hasTag(value, option) && "invisible")} />
                          {option}
                          {noteFor?.(option) && (
                            <span className="ml-auto pl-3 text-xs text-muted-foreground">{noteFor(option)}</span>
                          )}
                        </CommandItem>
                      ))}
                    </CommandGroup>
                  ),
              )}
              {text && !hasTag([...own, ...options], text) && (
                <CommandGroup>
                  <CommandItem value={`add ${text}`} onSelect={addTyped}>
                    <Plus className="mr-2 size-4" />
                    Add “{text}”
                  </CommandItem>
                </CommandGroup>
              )}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      {value.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {value.map((tag) => (
            <RemovableChip key={tag} label={tag} tone={tone} onRemove={() => onChange(withoutTags(value, [tag]))} />
          ))}
        </div>
      )}
    </div>
  );
};
