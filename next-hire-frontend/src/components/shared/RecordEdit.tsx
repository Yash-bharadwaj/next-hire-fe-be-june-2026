import type { ReactNode } from "react";
import { Pencil, Save, X } from "lucide-react";
import { Banner } from "@/components/shared/Banner";
import { RowsEditor } from "@/components/shared/RowsEditor";
import { ValueFields } from "@/components/shared/ValueFields";
import { Button } from "@/components/ui/button";
import type { RecordEdit } from "@/hooks/useRecordEdit";

interface EditButtonsProps {
  /** Such as "Edit Candidate". */
  label: string;
  mayEdit: boolean;
  edit: Pick<RecordEdit, "editing" | "start">;
  /** What else can be done with the record. */
  children?: ReactNode;
}

/** The buttons at the top of a record. While it is changed, `EditBar` has those that count. */
export const EditButtons = ({ label, mayEdit, edit, children }: EditButtonsProps) =>
  !edit.editing && (
    <>
      {children}
      {mayEdit && (
        <Button onClick={edit.start}>
          <Pencil />
          {label}
        </Button>
      )}
    </>
  );

interface EditBarProps {
  edit: Pick<RecordEdit, "editing" | "saving" | "cancel" | "save">;
  /** What isn't part of Save and Cancel, such as "Notes and documents". Left out on a page without tabs. */
  parts?: string;
}

/** Says that the page can be changed now. It stays in view on a long page, with Cancel and Save. */
export const EditBar = ({ edit, parts }: EditBarProps) =>
  edit.editing && (
    <Banner
      className="sticky top-2 z-20 shadow-md sm:items-center"
      title="You are editing"
      action={
        <div className="flex shrink-0 flex-wrap gap-2">
          <Button variant="outline" onClick={edit.cancel} disabled={edit.saving}>
            <X />
            Cancel
          </Button>
          <Button onClick={edit.save} loading={edit.saving}>
            {!edit.saving && <Save />}
            Save Changes
          </Button>
        </div>
      }
    >
      <p className={parts && "max-sm:hidden"}>
        {parts
          ? `Change what you need on any tab, then choose Save Changes. ${parts} are saved as soon as you add or change them.`
          : "Change what you need, then choose Save Changes."}
      </p>
    </Banner>
  );

interface EditableFieldsProps {
  edit: RecordEdit;
  /** The names of the fields that belong here. */
  names: readonly string[];
  /** What is shown while nothing is changed. */
  children: ReactNode;
}

/** A part of a record: shown as it is, or as fields while the record is changed. */
export const EditableFields = ({ edit, names, children }: EditableFieldsProps) => {
  if (!edit.editing) return <>{children}</>;
  const fields = names.flatMap((name) => edit.fields.find((field) => field.name === name) ?? []);
  return <ValueFields fields={fields} values={edit.values} onChange={edit.change} disabled={edit.saving} />;
};

interface EditableRowsProps {
  edit: RecordEdit;
  /** The name of the list. */
  name: string;
  children: ReactNode;
}

/** Entries of a record: shown as they are, or as rows to change, add and remove. */
export const EditableRows = ({ edit, name, children }: EditableRowsProps) => {
  if (!edit.editing) return <>{children}</>;
  return (
    <RowsEditor
      list={edit.lists[name]}
      rows={edit.rowsOf(name)}
      disabled={edit.saving}
      onChange={(rows) => edit.changeRows(name, rows)}
    />
  );
};
