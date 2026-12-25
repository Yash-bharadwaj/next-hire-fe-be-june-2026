import { Check, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

interface StepperProps {
  steps: { title: string; icon: LucideIcon }[];
  /** The position of the open step, from 0. */
  current: number;
}

/** Shows how far someone is in a form that has several steps. */
export const Stepper = ({ steps, current }: StepperProps) => (
  <ol className="flex items-center">
    {steps.flatMap(({ title, icon: Icon }, index) => {
      const done = index < current;
      const active = index === current;
      return [
        index > 0 && (
          <li
            key={`line-${title}`}
            aria-hidden
            className={cn("mx-2 h-0.5 flex-1 sm:mx-4", index <= current ? "bg-green-400" : "bg-border")}
          />
        ),
        <li key={title} aria-current={active ? "step" : undefined} className="flex flex-col items-center gap-2">
          <span
            className={cn(
              "flex h-10 w-10 items-center justify-center rounded-full border-2 transition-colors",
              active && "border-primary bg-primary text-primary-foreground",
              done && "border-green-200 bg-green-100 text-green-600",
              !active && !done && "border-border bg-muted text-muted-foreground",
            )}
          >
            {done ? <Check className="size-5" /> : <Icon className="size-5" />}
          </span>
          <span
            className={cn(
              "text-center text-xs font-medium sm:text-sm",
              active || done ? "text-green-600" : "text-muted-foreground",
            )}
          >
            {title}
          </span>
        </li>,
      ];
    })}
  </ol>
);
