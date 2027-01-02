import type { ReactNode } from "react";
import { ValueFields } from "@/components/shared/ValueFields";
import { Button } from "@/components/ui/button";
import { usePartForm } from "@/hooks/usePartForms";
import { useValueForm } from "@/hooks/useValueForm";
import type { FormField } from "@/lib/valueForm";

interface InlineFormProps {
  /** What it is for, such as "Edit Note". Read out by screen readers. */
  label: string;
  /** Such as "Save Note", because the page around it can have a Save of its own. */
  confirmText: string;
  fields: FormField[];
  /** The values to start with. */
  record?: object;
  busy: boolean;
  /** Something besides the fields was changed. */
  alsoChanged?: boolean;
  /** Gets the values as the server wants them, and says whether they were saved. */
  onSave: (values: Record<string, unknown>) => Promise<boolean>;
  onCancel: () => void;
  /** More of the form, below the fields. */
  children?: ReactNode;
}

/** Adds or changes one entry of a page in the place where it stands. The page's own Save saves it too. */
export const InlineForm = ({
  label,
  confirmText,
  fields,
  record,
  busy,
  alsoChanged = false,
  onSave,
  onCancel,
  children,
}: InlineFormProps) => {
  const { values, isChanged, change, submit } = useValueForm({ fields, record, onSave });
  usePartForm(isChanged || alsoChanged, async () => (await submit()) ?? false);

  return (
    <form
      noValidate
      aria-label={label}
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <ValueFields fields={fields} values={values} onChange={change} disabled={busy} />
      {children}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" size="sm" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
        <Button type="submit" size="sm" loading={busy}>
          {confirmText}
        </Button>
      </div>
    </form>
  );
};
