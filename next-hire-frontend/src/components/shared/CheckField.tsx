import { useId, type ReactNode } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";

interface CheckFieldProps {
  label: ReactNode;
  checked?: boolean;
  defaultChecked?: boolean;
  onChange?: (checked: boolean) => void;
  disabled?: boolean;
  error?: ReactNode;
  id?: string;
  className?: string;
}

/** A checkbox with its label. Clicking either one switches it. */
export const CheckField = ({ label, onChange, error, id, className, ...props }: CheckFieldProps) => {
  const generated = useId();
  const controlId = id ?? generated;
  return (
    <div className={className}>
      <div className="flex items-start gap-2">
        <Checkbox
          className="mt-0.5"
          id={controlId}
          onCheckedChange={(checked) => onChange?.(checked === true)}
          {...props}
        />
        <label
          htmlFor={controlId}
          className={cn(
            "text-sm text-foreground/80",
            props.disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer",
          )}
        >
          {label}
        </label>
      </div>
      {error && (
        <p role="alert" className="mt-1 text-xs text-red-600">
          {error}
        </p>
      )}
    </div>
  );
};
