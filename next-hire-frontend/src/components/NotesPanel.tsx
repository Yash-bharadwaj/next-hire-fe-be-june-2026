import { getErrorMessage } from "@/lib/errors";
import { FilterSelect } from "@/components/shared/FilterBar";
import { Field } from "@/components/shared/Field";
import { EmptyState } from "@/components/shared/States";
import { IconButton } from "@/components/shared/IconButton";
import { SearchInput } from "@/components/shared/SearchInput";
import { humanize, type Tone } from "@/lib/status";
import { ToneBadge } from "@/components/shared/StatusBadge";
import { useId, useState } from "react";
import { format } from "date-fns";
import { BookOpen, Pencil, History, Tags, Copy, Trash2, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { OptionSelect } from "@/components/shared/OptionSelect";
import { InlineForm } from "@/components/shared/InlineForm";
import { useAuth } from "@/contexts/AuthContext";
import { useAction } from "@/hooks/useAction";
import { useOpenEntry } from "@/hooks/useOpenEntry";
import type { FormField } from "@/lib/valueForm";
import { useConfirm } from "@/hooks/use-confirm";

const NOTE_CATEGORIES = [
  { value: "technical", label: "Technical" },
  { value: "behavioral", label: "Behavioral" },
  { value: "feedback", label: "Feedback" },
  { value: "general", label: "General" },
];

export type NoteCategory = "technical" | "behavioral" | "feedback" | "general";

export interface NoteRecord {
  id: string;
  title: string;
  content: string;
  category: NoteCategory;
  isPrivate: boolean;
  tags: string[];
  author: string;
  /** Id of the author; older notes may not have one. */
  by?: string;
  at: string;
}

export interface NoteFormData {
  title?: string;
  content: string;
  category?: NoteCategory;
  isPrivate?: boolean;
  tags?: string[];
}

const CATEGORY_TONES: Record<NoteCategory, Tone> = {
  technical: "blue",
  behavioral: "purple",
  feedback: "yellow",
  general: "gray",
};

const NOTE_FIELDS: FormField[] = [
  { name: "title", label: "Title", placeholder: "Note title..." },
  { name: "category", label: "Category", type: "select", required: true, options: NOTE_CATEGORIES },
  { name: "content", label: "Content", type: "multiline", required: true, placeholder: "Write your note..." },
  { name: "tags", label: "Tags", type: "tags", placeholder: "Add a tag" },
];

interface ExtraAddField {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: Array<{ value: string; label: string }>;
  placeholder?: string;
  required?: boolean;
}

interface NotesPanelProps {
  title?: string;
  description?: string;
  notes: NoteRecord[];
  /** Who outside the team can read notes that aren't private, e.g. "The candidate". */
  otherReaders?: string;
  /** Only recruiters write notes; others read the public ones. */
  canEdit?: boolean;
  /** What to do to add one, while the page only shows them. */
  hint?: string;
  onAdd: (data: NoteFormData) => Promise<void>;
  onUpdate: (noteId: string, data: NoteFormData) => Promise<void>;
  onDelete: (noteId: string) => Promise<void>;
  // Optional extra selector shown while adding a note, for cases where a
  // note must be scoped to one of several targets before it can be added
  // (e.g. "which of this candidate's submissions is this note about?").
  extraAddField?: ExtraAddField;
}

interface NoteFormProps {
  /** The note to change. Without one, it adds a note. */
  note?: NoteRecord;
  extraAddField?: ExtraAddField;
  otherReaders?: string;
  onSave: (data: NoteFormData) => Promise<void>;
  onClose: () => void;
}

/** Writes a note, in the place where it will stand. */
const NoteForm = ({ note, extraAddField, otherReaders, onSave, onClose }: NoteFormProps) => {
  const switchId = useId();
  const [isPrivate, setIsPrivate] = useState(note?.isPrivate ?? false);
  const { busy, runAndConfirm } = useAction();

  const handleSave = async (values: Record<string, unknown>) => {
    if (extraAddField?.required && !extraAddField.value) {
      toast.error(`${extraAddField.label} is required`);
      return false;
    }
    const data = { ...values, title: values.title ?? "", isPrivate } as NoteFormData;
    const saved = await runAndConfirm(
      () => onSave(data),
      note
        ? { success: "Note updated", failure: "Couldn't update note" }
        : { success: "Note added", failure: "Couldn't add note" },
    );
    if (saved) onClose();
    return saved;
  };

  return (
    <Card>
      <CardContent className="pt-6">
        <InlineForm
          label={note ? "Edit Note" : "Add Note"}
          confirmText={note ? "Save Note" : "Add Note"}
          fields={NOTE_FIELDS}
          record={note ?? { category: "general" }}
          busy={busy}
          alsoChanged={isPrivate !== (note?.isPrivate ?? false)}
          onSave={handleSave}
          onCancel={onClose}
        >
          {extraAddField && (
            <Field label={extraAddField.label} required={extraAddField.required}>
              <OptionSelect
                value={extraAddField.value}
                onChange={extraAddField.onChange}
                placeholder={extraAddField.placeholder}
                options={extraAddField.options}
              />
            </Field>
          )}
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <Switch id={switchId} checked={isPrivate} onCheckedChange={setIsPrivate} />
              <Label htmlFor={switchId}>Private note, only for you</Label>
            </div>
            {otherReaders && !isPrivate && (
              <p className="text-sm text-muted-foreground">{otherReaders} can read this note.</p>
            )}
          </div>
        </InlineForm>
      </CardContent>
    </Card>
  );
};

export const NotesPanel = ({
  title = "Notes",
  description = "Comprehensive notes and feedback in one place",
  notes,
  otherReaders,
  canEdit = true,
  hint,
  onAdd,
  onUpdate,
  onDelete,
  extraAddField,
}: NotesPanelProps) => {
  const confirm = useConfirm();
  const { user } = useAuth();
  /** A note stays the words of whoever wrote it. */
  const canChange = (note: NoteRecord) => canEdit && (!note.by || note.by === user?.id);
  const [categoryFilter, setCategoryFilter] = useState<"all" | NoteCategory>("all");
  const [search, setSearch] = useState("");
  const [deletingNoteId, setDeletingNoteId] = useState<string | null>(null);

  const [openNote, setOpenNote] = useOpenEntry(canEdit);

  const filteredNotes = notes.filter((note) => {
    const matchesFilter = categoryFilter === "all" || note.category === categoryFilter;
    const q = search.toLowerCase();
    const matchesSearch =
      !q ||
      note.title.toLowerCase().includes(q) ||
      note.content.toLowerCase().includes(q) ||
      note.tags.some((t) => t.toLowerCase().includes(q));
    return matchesFilter && matchesSearch;
  });

  const handleCopy = async (note: NoteRecord) => {
    const text = `${note.title || "Note"}\n\n${note.content}\n\n— ${note.author}, ${format(new Date(note.at), "PPP")}`;
    await navigator.clipboard.writeText(text);
    toast.success("Note copied to clipboard");
  };

  const handleDelete = async (note: NoteRecord) => {
    if (
      !(await confirm({
        title: "Delete this note?",
        description: "This action cannot be undone.",
        confirmText: "Delete",
        variant: "destructive",
      }))
    )
      return;
    setDeletingNoteId(note.id);
    try {
      await onDelete(note.id);
      toast.success("Note deleted");
    } catch (err) {
      toast.error(getErrorMessage(err, "Couldn't delete note"));
    } finally {
      setDeletingNoteId(null);
    }
  };

  return (
    <div className="space-y-6">
      <Card className="border-0 shadow-lg bg-gradient-to-br from-green-50 to-white">
        <CardHeader>
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div>
              <CardTitle className="flex items-center gap-2">
                <BookOpen className="size-5 text-green-600" />
                {title}
              </CardTitle>
              <CardDescription>{description}</CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <FilterSelect
                label="Category"
                allLabel="All Notes"
                value={categoryFilter}
                onChange={(v) => setCategoryFilter(v as "all" | NoteCategory)}
                options={NOTE_CATEGORIES}
              />
              {canEdit && (
                <Button size="sm" onClick={() => setOpenNote("new")} disabled={openNote === "new"}>
                  <Plus />
                  Add Note
                </Button>
              )}
            </div>
          </div>

          <div className="flex items-center justify-between pt-4 border-t flex-wrap gap-3">
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder="Search notes..."
              className="flex-1 max-w-md"
            />
            <div className="flex items-center gap-4 text-sm">
              <span className="text-green-600">Total: {notes.length}</span>
              {canEdit && (
                <>
                  <span className="text-blue-600">Public: {notes.filter((n) => !n.isPrivate).length}</span>
                  <span className="text-orange-600">Private: {notes.filter((n) => n.isPrivate).length}</span>
                </>
              )}
            </div>
          </div>
        </CardHeader>
      </Card>

      <div className="space-y-4">
        {openNote === "new" && (
          <NoteForm
            extraAddField={extraAddField}
            otherReaders={otherReaders}
            onSave={onAdd}
            onClose={() => setOpenNote(undefined)}
          />
        )}
        {filteredNotes.length === 0 ? (
          <Card className="border-0 shadow-lg">
            <CardContent className="p-0">
              <EmptyState
                compact
                icon={BookOpen}
                title={notes.length === 0 ? "No notes yet" : "No notes found"}
                description={
                  notes.length > 0 ? "Try a different filter or search." : canEdit ? "Start taking notes." : hint
                }
              />
            </CardContent>
          </Card>
        ) : (
          filteredNotes.map((note) =>
            note.id === openNote ? (
              <NoteForm
                key={note.id}
                note={note}
                otherReaders={otherReaders}
                onSave={(data) => onUpdate(note.id, data)}
                onClose={() => setOpenNote(undefined)}
              />
            ) : (
              <Card key={note.id} className="border-0 shadow-md hover:shadow-lg transition-all duration-300">
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between flex-wrap gap-2">
                    <div className="flex-1">
                      <div className="flex items-center gap-2 mb-2">
                        <h3 className="font-semibold text-foreground">{note.title || "Untitled Note"}</h3>
                        {note.isPrivate && <ToneBadge tone="orange">Private</ToneBadge>}
                      </div>
                      <div className="flex items-center gap-4 text-sm text-muted-foreground">
                        <span className="flex items-center gap-1">
                          <Pencil className="size-4" />
                          {note.author}
                        </span>
                        <span className="flex items-center gap-1">
                          <History className="size-4" />
                          {format(new Date(note.at), "MMM d, yyyy 'at' h:mm a")}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 flex-shrink-0">
                      <ToneBadge tone={CATEGORY_TONES[note.category]}>{humanize(note.category)}</ToneBadge>
                      {canChange(note) && (
                        <IconButton label="Edit" icon={Pencil} onClick={() => setOpenNote(note.id)} />
                      )}
                      <IconButton label="Copy" icon={Copy} onClick={() => handleCopy(note)} />
                      {canChange(note) && (
                        <IconButton
                          label="Delete"
                          icon={Trash2}
                          danger
                          onClick={() => handleDelete(note)}
                          loading={deletingNoteId === note.id}
                        />
                      )}
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="pt-0">
                  <p className="text-foreground/80 leading-relaxed mb-4 whitespace-pre-wrap">{note.content}</p>

                  {note.tags.length > 0 && (
                    <div className="flex items-center gap-2">
                      <Tags className="size-4 text-muted-foreground/70" />
                      <div className="flex flex-wrap gap-1">
                        {note.tags.map((tag) => (
                          <span key={tag} className="px-2 py-1 bg-muted text-muted-foreground text-xs rounded-full">
                            #{tag}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            ),
          )
        )}
      </div>
    </div>
  );
};
