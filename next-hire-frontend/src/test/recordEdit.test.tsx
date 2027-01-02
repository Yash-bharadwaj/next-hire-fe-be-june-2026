import { useState } from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { InlineForm } from "@/components/shared/InlineForm";
import { EditableFields, EditBar, EditButtons } from "@/components/shared/RecordEdit";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ConfirmProvider } from "@/hooks/use-confirm";
import { useRecordEdit } from "@/hooks/useRecordEdit";
import type { FormField } from "@/lib/valueForm";

const FIELDS: FormField[] = [{ name: "title", label: "Title", required: true }];
const NOTE: FormField[] = [{ name: "text", label: "Text", required: true }];

const saveRecord = vi.fn(async () => true);
const saveNote = vi.fn(async () => true);

/** A record with one field on the first tab and a note, which saves on its own, on the second. */
const RecordPage = ({ mayEdit = true }: { mayEdit?: boolean }) => {
  const [record, setRecord] = useState({ title: "Welder" });
  const edit = useRecordEdit({
    record,
    fieldsOf: () => FIELDS,
    allFields: FIELDS,
    mayEdit,
    onSave: async (changes) => {
      setRecord((known) => ({ ...known, ...changes }));
      return saveRecord();
    },
  });
  const { canEdit, hint } = edit.parts();
  return (
    <>
      <EditButtons label="Edit Job" mayEdit={mayEdit} edit={edit} />
      <EditBar edit={edit} parts="Notes" />
      <Tabs defaultValue="job">
        <TabsList>
          <TabsTrigger value="job">Job</TabsTrigger>
          <TabsTrigger value="notes">Notes</TabsTrigger>
        </TabsList>
        <TabsContent value="job">
          <EditableFields edit={edit} names={["title"]}>
            <p>{record.title}</p>
          </EditableFields>
        </TabsContent>
        <TabsContent value="notes" keep={edit.editing}>
          {canEdit ? (
            <InlineForm
              label="Add Note"
              confirmText="Add Note"
              fields={NOTE}
              busy={false}
              onSave={saveNote}
              onCancel={() => undefined}
            />
          ) : (
            <p>{hint}</p>
          )}
        </TabsContent>
      </Tabs>
    </>
  );
};

const open = (page = <RecordPage />) => {
  render(
    <MemoryRouter>
      <ConfirmProvider>{page}</ConfirmProvider>
    </MemoryRouter>,
  );
  return userEvent.setup();
};
const press = (name: string) => screen.getByRole("button", { name });
const tab = (name: string) => screen.getByRole("tab", { name });

describe("a record that is changed on its own page", () => {
  beforeEach(() => vi.clearAllMocks());

  it("shows no field until somebody presses Edit, and says how to add a part", async () => {
    const user = open();
    expect(screen.getByText("Welder")).toBeTruthy();
    expect(screen.queryByRole("textbox")).toBeNull();
    await user.click(tab("Notes"));
    expect(screen.getByText("Choose Edit to add one.")).toBeTruthy();
    await user.click(press("Edit Job"));
    expect(screen.getByText("You are editing")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Edit Job" })).toBeNull();
  });

  it("saves the record together with a note that is still open on another tab", async () => {
    const user = open();
    await user.click(press("Edit Job"));
    await user.clear(screen.getByRole("textbox", { name: /Title/ }));
    await user.type(screen.getByRole("textbox", { name: /Title/ }), "Senior Welder");
    await user.click(tab("Notes"));
    await user.type(screen.getByRole("textbox", { name: /Text/ }), "Call him");
    await user.click(tab("Job"));
    await user.click(press("Save Changes"));
    await waitFor(() => expect(screen.getByText("Senior Welder")).toBeTruthy());
    expect(saveNote).toHaveBeenCalledWith({ text: "Call him" });
    expect(saveRecord).toHaveBeenCalledOnce();
    expect(screen.queryByText("You are editing")).toBeNull();
  });

  it("stays open when the note can't be saved", async () => {
    saveNote.mockResolvedValueOnce(false);
    const user = open();
    await user.click(press("Edit Job"));
    await user.click(tab("Notes"));
    await user.type(screen.getByRole("textbox", { name: /Text/ }), "Call him");
    await user.click(press("Save Changes"));
    expect(screen.getByText("You are editing")).toBeTruthy();
    expect(saveRecord).not.toHaveBeenCalled();
  });

  it("asks before something typed is thrown away", async () => {
    const user = open();
    await user.click(press("Edit Job"));
    await user.click(tab("Notes"));
    await user.type(screen.getByRole("textbox", { name: /Text/ }), "Call him");
    await user.click(screen.getAllByRole("button", { name: "Cancel" })[0]);
    await user.click(await screen.findByRole("button", { name: "Leave" }));
    await waitFor(() => expect(screen.queryByText("You are editing")).toBeNull());
    expect(saveNote).not.toHaveBeenCalled();
  });
});
