import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { useUnsavedParts } from "@/hooks/usePartForms";
import { useAskBeforeLeaving } from "@/hooks/useUnsavedChanges";
import { EDIT_PARAM } from "@/lib/editLink";
import { findProblem, toFormValues, toServerValues, type FormField, type FormValues } from "@/lib/valueForm";

/**
 * Whether the page of a record shows it or changes it. Both use the same page:
 * nothing can be changed until somebody presses Edit.
 */
export const useEditMode = (mayEdit: boolean) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const isOpen = searchParams.get(EDIT_PARAM) === "true";
  const setEditing = (editing: boolean) =>
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (editing) next.set(EDIT_PARAM, "true");
        else next.delete(EDIT_PARAM);
        return next;
      },
      { replace: true },
    );
  return { editing: isOpen && mayEdit, setEditing };
};

/** Entries that belong to a record, such as the work history of a candidate. */
export interface RecordList {
  /** What one entry is called, such as "job". */
  noun: string;
  /** The fields of one entry. */
  fields: FormField[];
  /** With few short fields, side by side. */
  dense?: boolean;
}

/** One entry of a list. A new one has an id of its own, which the server doesn't know. */
export type RecordRow = FormValues & { id: string };

const NO_LISTS: Record<string, RecordList> = {};

const toRows = ({ fields }: RecordList, entries: unknown): RecordRow[] =>
  ((entries as { id?: string }[] | null | undefined) ?? []).map((entry, index) => ({
    ...toFormValues(fields, entry),
    id: entry.id ?? String(index),
  }));

interface UseRecordEditOptions {
  /** Undefined while it loads. */
  record: object | undefined;
  /** Every field that can be changed, on whichever tab. What is shown can depend on what is filled in. */
  fieldsOf: (values: FormValues) => FormField[];
  /** With every field that a choice can bring up, so that none of them starts without a value. */
  allFields: FormField[];
  mayEdit: boolean;
  /** By the name that the list has on the record. */
  lists?: Record<string, RecordList>;
  /** Saves what was changed, and says whether that worked. */
  onSave: (changes: Record<string, unknown>, values: FormValues) => Promise<boolean>;
  /** What else follows from a change, such as an amount from a percentage. */
  follow?: (values: FormValues, changes: FormValues) => FormValues;
  /** Changes on the page that aren't one of the fields, such as a table of amounts. */
  alsoChanged?: boolean;
  /** Puts those back. */
  onCancel?: () => void;
}

interface PartsState {
  editing: boolean;
  mayEdit: boolean;
  /** Whether this person may add and change parts of this kind at all. */
  mayAdd?: boolean;
}

/**
 * For notes, tasks and documents, which are saved one by one. They follow Edit
 * too, but whoever can't edit the record may still add theirs.
 */
export const partsOf = ({ editing, mayEdit, mayAdd = true }: PartsState) => ({
  canEdit: mayAdd && (editing || !mayEdit),
  /** What an empty list says while the page only shows the record. */
  hint: mayAdd && mayEdit && !editing ? "Choose Edit to add one." : undefined,
});

const justChange = (values: FormValues, changes: FormValues): FormValues => ({ ...values, ...changes });

/** Changes a record on its own page, over all tabs, with one Save and one Cancel. */
export const useRecordEdit = ({
  record,
  fieldsOf,
  allFields,
  lists = NO_LISTS,
  mayEdit,
  onSave,
  follow = justChange,
  alsoChanged = false,
  onCancel,
}: UseRecordEditOptions) => {
  const { editing, setEditing } = useEditMode(mayEdit);
  const [saving, setSaving] = useState(false);
  /** Only what differs from the record, so that news from the server isn't overwritten by an old value. */
  const [draft, setDraft] = useState<FormValues>({});

  const [listDraft, setListDraft] = useState<Record<string, RecordRow[]>>({});

  const stored = toFormValues(allFields, record);
  const values = { ...stored, ...draft };
  const fields = fieldsOf(values);
  const isSame = (name: string) => JSON.stringify(values[name]) === JSON.stringify(stored[name]);
  const changed = fields.filter(({ name }) => !isSame(name));
  const storedRows = (name: string) => toRows(lists[name], (record as Record<string, unknown> | undefined)?.[name]);
  const rowsOf = (name: string) => listDraft[name] ?? storedRows(name);
  const changedLists = Object.keys(listDraft).filter(
    (name) => JSON.stringify(listDraft[name]) !== JSON.stringify(storedRows(name)),
  );
  const isRecordChanged = editing && (changed.length > 0 || changedLists.length > 0 || alsoChanged);
  const { hasUnsavedParts, saveParts } = useUnsavedParts();
  const isChanged = isRecordChanged || hasUnsavedParts;
  const leave = useAskBeforeLeaving(isChanged);

  const close = () => {
    setDraft({});
    setListDraft({});
    setEditing(false);
  };

  const findListProblem = () => {
    for (const name of changedLists) {
      const { noun, fields: entryFields } = lists[name];
      for (const [index, row] of rowsOf(name).entries()) {
        const problem = findProblem(entryFields, row);
        if (problem) return `${problem} in ${noun} ${index + 1}`;
      }
    }
  };

  const changes = () => ({
    ...toServerValues(changed, values),
    ...Object.fromEntries(
      changedLists.map((name) => [
        name,
        rowsOf(name).map((row) => ({ ...toServerValues(lists[name].fields, row), id: row.id })),
      ]),
    ),
  });

  const save = async () => {
    const problem = findProblem(fields, values, record) ?? findListProblem();
    if (problem) {
      toast.error(problem);
      return;
    }
    setSaving(true);
    try {
      if ((await saveParts()) && (!isRecordChanged || (await onSave(changes(), values)))) close();
    } finally {
      setSaving(false);
    }
  };

  return {
    editing,
    parts: (mayAdd?: boolean) => partsOf({ editing, mayEdit, mayAdd }),
    saving,
    isChanged,
    values,
    fields,
    change: (changes: FormValues) => setDraft((known) => follow({ ...stored, ...known }, changes)),
    lists,
    rowsOf,
    changeRows: (name: string, rows: RecordRow[]) => setListDraft((known) => ({ ...known, [name]: rows })),
    start: () => setEditing(true),
    cancel: () =>
      void leave(() => {
        onCancel?.();
        close();
      }),
    save: () => void save(),
    /** For buttons that lead away from the page. */
    leave,
  };
};

export type RecordEdit = ReturnType<typeof useRecordEdit>;
