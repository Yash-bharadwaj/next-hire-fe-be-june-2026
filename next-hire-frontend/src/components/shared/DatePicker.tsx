import { forwardRef, lazy, Suspense, useState } from "react";
import { CalendarIcon, X } from "lucide-react";
import { useFieldProps } from "@/components/ui/field-context";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDay, parseDay, toDayValue } from "@/lib/format";
import { cn } from "@/lib/utils";

const Calendar = lazy(() => import("@/components/ui/calendar").then((module) => ({ default: module.Calendar })));

interface DatePickerProps {
  /** A day as "2026-01-31", or empty. */
  value?: string | null;
  onChange: (value: string) => void;
  /** The first and last day that can be picked, as "2026-01-31". */
  min?: string;
  max?: string;
  placeholder?: string;
  /** Hides the button that empties the date. */
  required?: boolean;
  disabled?: boolean;
  id?: string;
  className?: string;
  "aria-label"?: string;
  "aria-invalid"?: boolean | "true" | "false";
  "aria-describedby"?: string;
}

/** Every place where a day is picked. Works with days, never with times. */
export const DatePicker = forwardRef<HTMLButtonElement, DatePickerProps>(
  ({ value, onChange, min, max, placeholder = "Pick a date", required, disabled, id, className, ...aria }, ref) => {
    const [open, setOpen] = useState(false);
    const field = useFieldProps(id);
    const selected = value ? (parseDay(value) ?? undefined) : undefined;
    const from = min ? (parseDay(min) ?? undefined) : undefined;
    const to = max ? (parseDay(max) ?? undefined) : undefined;
    const thisYear = new Date().getFullYear();

    return (
      <div className={cn("relative", className)}>
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <button
              ref={ref}
              type="button"
              {...field}
              disabled={disabled}
              className={cn(
                "flex h-9 w-full items-center gap-2 rounded-md border border-input bg-background px-3 text-left text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 aria-[invalid=true]:border-red-500",
                !selected && "text-muted-foreground",
              )}
              {...aria}
            >
              <CalendarIcon aria-hidden className="h-4 w-4 shrink-0 text-muted-foreground/70" />
              <span className="truncate">{selected ? formatDay(value) : placeholder}</span>
            </button>
          </PopoverTrigger>
          <PopoverContent aria-label="Choose a date" className="w-auto p-0" align="start">
            <Suspense fallback={<Skeleton className="m-3 h-72 w-64" />}>
              <Calendar
                mode="single"
                selected={selected}
                defaultMonth={selected ?? from}
                captionLayout="dropdown-buttons"
                fromYear={from?.getFullYear() ?? thisYear - 60}
                toYear={to?.getFullYear() ?? thisYear + 10}
                disabled={[...(from ? [{ before: from }] : []), ...(to ? [{ after: to }] : [])]}
                onSelect={(day) => {
                  if (day) onChange(toDayValue(day));
                  setOpen(false);
                }}
                initialFocus
              />
            </Suspense>
          </PopoverContent>
        </Popover>
        {selected && !required && !disabled && (
          <button
            type="button"
            aria-label="Clear date"
            onClick={() => onChange("")}
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground/70 hover:text-muted-foreground"
          >
            <X className="size-4" />
          </button>
        )}
      </div>
    );
  },
);
DatePicker.displayName = "DatePicker";
