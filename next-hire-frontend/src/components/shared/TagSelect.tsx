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
  /** What one of them is called, for the button that adds more: "skill". */
  noun: string;
  /** How many can be chosen, and what to do with more. */
  limit?: { most: number; advice: string };
  /** Those that most people need, to choose with one click. */
  suggestions?: string[];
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
  noun,
  limit,
  suggestions = [],
}: TagSelectProps) => {
  const field = useFieldProps();
  const [isOpen, setIsOpen] = useState(false);
  const [typed, setTyped] = useState("");

  const options = useMemo(() => groups.flatMap((group) => group.options), [groups]);
  const own = withoutTags(value, options);
  const suggested = withoutTags(suggestions, value);
  const text = typed.trim();
  const isFull = !!limit && value.length >= limit.most;
  /** A list that is too long already can get shorter, but not longer. */
  const change = (next: string[]) =>
    onChange(limit && next.length > value.length ? next.slice(0, Math.max(limit.most, value.length)) : next);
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
    change(hasTag(value, option) ? withoutTags(value, [option]) : [...value, option]);
    setTyped("");
  };

  const addTyped = () => {
    // A word that is in the list after all is written as it is there.
    const words = addTags([], typed).map((word) => options.find((option) => isSameTag(option, word)) ?? word);
    change(addTags(value, words.join(",")));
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
            className="w-full justify-between font-normal text-muted-foreground"
          >
            <span className="flex min-w-0 items-center gap-2">
              {value.length > 0 && !isFull && <Plus className="size-4 text-green-700" />}
              <span className="truncate">
                {!value.length ? placeholder : isFull ? `${value.length} chosen` : `Add another ${noun}`}
              </span>
            </span>
            <ChevronsUpDown className="opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0" align="start">
          <Command shouldFilter={false}>
            <CommandInput placeholder={searchPlaceholder} value={typed} onValueChange={setTyped} />
            {isFull && (
              <p role="status" className="border-b bg-amber-50 px-3 py-2 text-xs text-amber-900">
                {limit.advice}
              </p>
            )}
            {/* A click in the list leaves the cursor in the search. */}
            <CommandList onMouseDown={(event) => event.preventDefault()}>
              {shown.map(
                (group) =>
                  group.options.length > 0 && (
                    <CommandGroup key={group.label ?? "found"} heading={group.label}>
                      {group.options.map((option) => (
                        <CommandItem
                          key={option}
                          value={option}
                          disabled={isFull && !hasTag(value, option)}
                          onSelect={() => toggle(option)}
                        >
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
              {text && !isFull && !hasTag([...own, ...options], text) && (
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
      {suggested.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted-foreground">Suggested:</span>
          {suggested.map((tag) => (
            <Button
              key={tag}
              type="button"
              variant="outline"
              size="sm"
              className="h-7 px-2 text-xs"
              onClick={() => change([...value, tag])}
            >
              <Plus />
              {tag}
            </Button>
          ))}
        </div>
      )}
    </div>
  );
};
