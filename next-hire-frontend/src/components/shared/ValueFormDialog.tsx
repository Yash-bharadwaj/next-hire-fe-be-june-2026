import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { FormDialog } from "@/components/shared/FormDialog";
import { ValueFields } from "@/components/shared/ValueFields";
import { findMissing, toFormValues, toServerValues, type FormField } from "@/lib/valueForm";

interface ValueFormDialogProps {
  title: string;
  description: ReactNode;
  confirmText: string;
  fields: FormField[];
  /** The values to start with. */
  record?: object;
  busy?: boolean;
  size?: "sm" | "md" | "lg";
  /** Gets the values as the server wants them: numbers as numbers, empty fields as null. */
  onSave: (values: Record<string, unknown>) => void;
  onClose: () => void;
  /** More of the form, below the fields. */
  children?: ReactNode;
}

/** A dialog that adds or edits something from a list of fields. Show it only while it is open. */
export const ValueFormDialog = ({
  title,
  description,
  confirmText,
  fields,
  record,
  busy,
  size,
  onSave,
  onClose,
  children,
}: ValueFormDialogProps) => {
  const [values, setValues] = useState(() => toFormValues(fields, record));

  const handleConfirm = () => {
    const missing = findMissing(fields, values);
    if (missing) toast.error(`${missing.label} is required`);
    else onSave(toServerValues(fields, values));
  };

  return (
    <FormDialog
      title={title}
      description={description}
      confirmText={confirmText}
      busy={busy}
      size={size}
      onConfirm={handleConfirm}
      onClose={onClose}
    >
      <ValueFields
        fields={fields}
        values={values}
        onChange={(changes) => setValues((known) => ({ ...known, ...changes }))}
      />
      {children}
    </FormDialog>
  );
};
