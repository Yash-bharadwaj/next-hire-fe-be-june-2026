import { Spinner } from "@/components/ui/spinner";
import { useEffect, useRef, useState } from "react";
import { Search, X, type LucideIcon } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

interface SearchInputProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  /** Read out by screen readers. The placeholder is used when left out. */
  label?: string;
  id?: string;
  icon?: LucideIcon;
  /** Shows the circular loader in place of the icon. */
  loading?: boolean;
  /** Milliseconds to wait after the last key before `onChange` runs. */
  delay?: number;
  /** For searches that only run on request. */
  onEnter?: () => void;
  autoFocus?: boolean;
  /** Sets the width. */
  className?: string;
}

/** Every search box: an icon in front and a button that clears it. */
export const SearchInput = ({
  value,
  onChange,
  placeholder = "Search...",
  label,
  id,
  icon: Icon = Search,
  loading,
  delay = 0,
  onEnter,
  autoFocus,
  className,
}: SearchInputProps) => {
  const [draft, setDraft] = useState(value);
  const timer = useRef<number>();
  const input = useRef<HTMLInputElement>(null);

  // Follow changes made elsewhere, such as "Clear all".
  useEffect(() => setDraft(value), [value]);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const update = (next: string, wait: number) => {
    window.clearTimeout(timer.current);
    setDraft(next);
    if (wait === 0) onChange(next);
    else timer.current = window.setTimeout(() => onChange(next), wait);
  };

  return (
    <div className={cn("relative", className)}>
      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground/70">
        {loading ? <Spinner className="text-primary" /> : <Icon className="size-4" />}
      </span>
      <Input
        ref={input}
        id={id}
        value={draft}
        placeholder={placeholder}
        aria-label={id && !label ? undefined : (label ?? placeholder.replace(/\.+$/, ""))}
        autoFocus={autoFocus}
        onChange={(event) => update(event.target.value, delay)}
        onKeyDown={(event) => {
          if (event.key !== "Enter") return;
          if (draft !== value) update(draft, 0);
          onEnter?.();
        }}
        className={cn("pl-9", draft && "pr-9")}
      />
      {draft && (
        <button
          type="button"
          aria-label="Clear"
          onClick={() => {
            update("", 0);
            input.current?.focus();
          }}
          className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground/70 hover:text-foreground/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X className="size-4" />
        </button>
      )}
    </div>
  );
};
