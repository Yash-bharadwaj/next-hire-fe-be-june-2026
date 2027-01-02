import type { ReactNode } from "react";
import { FormDialog } from "@/components/shared/FormDialog";
import { ValueFields } from "@/components/shared/ValueFields";
import { useValueForm } from "@/hooks/useValueForm";
import type { FormField } from "@/lib/valueForm";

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

/** A dialog that adds something from a list of fields. Show it only while it is open. */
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
  const { values, change, submit } = useValueForm({ fields, record, onSave });

  return (
    <FormDialog
      title={title}
      description={description}
      confirmText={confirmText}
      busy={busy}
      size={size}
      onConfirm={submit}
      onClose={onClose}
    >
      <ValueFields fields={fields} values={values} onChange={change} />
      {children}
    </FormDialog>
  );
};
