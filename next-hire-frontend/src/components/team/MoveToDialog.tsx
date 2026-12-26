import { useState, type ReactNode } from "react";
import { Field } from "@/components/shared/Field";
import { FormDialog } from "@/components/shared/FormDialog";
import { Combobox } from "@/components/ui/combobox";

interface MoveToDialogProps {
  title: string;
  description: ReactNode;
  /** What the people get instead, such as "Department". */
  label: string;
  options: { value: string; label: string }[];
  busy: boolean;
  onConfirm: (id: string) => void;
  onClose: () => void;
}

/** Deletes a role or department that people still have: first says where those people go. */
export const MoveToDialog = ({ title, description, label, options, busy, onConfirm, onClose }: MoveToDialogProps) => {
  const [id, setId] = useState("");
  return (
    <FormDialog
      title={title}
      description={description}
      confirmText="Move and Delete"
      disabled={!id}
      busy={busy}
      size="sm"
      onConfirm={() => onConfirm(id)}
      onClose={onClose}
    >
      <Field label={label} required>
        <Combobox options={options} value={id} onChange={setId} placeholder={`Select ${label.toLowerCase()}`} />
      </Field>
    </FormDialog>
  );
};
