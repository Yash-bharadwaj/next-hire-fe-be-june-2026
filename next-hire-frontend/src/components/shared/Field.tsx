import { useId, useMemo, type ReactNode } from "react";
import { FieldContext } from "@/components/ui/field-context";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

interface FieldProps {
  label: ReactNode;
  required?: boolean;
  /** Something beside the label, such as a link. */
  labelAction?: ReactNode;
  /** Short help under the control. */
  hint?: ReactNode;
  /** What is wrong with the value. Replaces the hint. */
  error?: ReactNode;
  /** Only when the control has its own id; otherwise the two are joined automatically. */
  htmlFor?: string;
  className?: string;
  /** One control: an input, a select, a date or a text area. */
  children: ReactNode;
}

/** A label with its control. Every form uses it, so spacing and labels match. */
export const Field = ({ label, required, labelAction, hint, error, htmlFor, className, children }: FieldProps) => {
  const generated = useId();
  const invalid = Boolean(error);
  const field = useMemo(() => ({ id: generated, invalid }), [generated, invalid]);
  return (
    <div className={cn("space-y-1.5", className)}>
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor={htmlFor ?? generated} className="block text-foreground/80">
          {label}
          {required && (
            <span aria-hidden className="ml-0.5 text-red-500">
              *
            </span>
          )}
        </Label>
        {labelAction}
      </div>
      <FieldContext.Provider value={field}>{children}</FieldContext.Provider>
      {error ? (
        <p role="alert" className="text-xs text-red-600">
          {error}
        </p>
      ) : (
        hint && <p className="text-xs text-muted-foreground">{hint}</p>
      )}
    </div>
  );
};

/** The label of something that may stay empty. */
export const OptionalLabel = ({ children }: { children: ReactNode }) => (
  <>
    {children} <span className="font-normal text-muted-foreground">(opt.)</span>
  </>
);
