import { Response } from "express";
import { randomUUID } from "crypto";
import { Model } from "sequelize";
import { AuthenticatedRequest } from "../middleware/auth";
import { asyncHandler, createError } from "../middleware/errorHandler";
import { formatUserName } from "./notesAndAttachments";
import { uploadDocument } from "../services/storageService";
import { assertUsableFileReference } from "../services/fileAccessService";
import type { StoredAttachment, StoredNote } from "../types/records";

interface NoteableRecord extends Model {
  notes_history?: StoredNote[];
  attachments?: StoredAttachment[];
  notes?: string | null;
}

const latestPublicNote = (history: StoredNote[]): string | null => {
  const note = [...history].reverse().find((entry) => !entry.isPrivate);
  return note?.content ?? note?.note ?? null;
};

interface NoteHandlersOptions<T extends NoteableRecord> {
  // Route param holding this record's id - "id" for most entities,
  // "submissionId" for the submission notes routes.
  idParam?: string;
  // Used in error messages, e.g. "interview", "placement".
  entityLabel: string;
  findRecord: (id: string) => Promise<T | null>;
  // Interview/Submission also mirror the latest note that isn't private into
  // a flat `notes` field, for a quick-glance view; Placement/BusinessPartner
  // don't.
  mirrorToNotesField?: boolean;
  // BusinessPartner also touches last_activity_at on addNote/addAttachment
  // (not on edit/delete) - other entities have no equivalent field.
  extraFieldsOnWrite?: () => Record<string, unknown>;
}

/** The note and file routes of a record. Who may use them is up to the rule of the route. */
export function createNoteHandlers<T extends NoteableRecord>(opts: NoteHandlersOptions<T>) {
  const idParam = opts.idParam || "id";
  const label = opts.entityLabel;
  const notFoundMessage = `${label.charAt(0).toUpperCase()}${label.slice(1)} not found`;

  // A changed or deleted note must not live on in the flat field.
  const refreshMirror = (record: T, changed: StoredNote, history: StoredNote[]) => {
    const isMirrored = opts.mirrorToNotesField && record.notes === (changed.content ?? changed.note);
    return isMirrored ? { notes: latestPublicNote(history) } : {};
  };

  const loadRecord = async (req: AuthenticatedRequest) => {
    const record = await opts.findRecord(req.params[idParam]);
    if (!record) throw createError(notFoundMessage, 404);
    return record;
  };

  /** Everyone on the record can read a public note, but it stays the words of the person who wrote it. */
  const findOwnNote = (history: StoredNote[], req: AuthenticatedRequest) => {
    const index = history.findIndex((note) => note.id === req.params.noteId);
    const note = history[index];
    const userId = req.user?.userId;
    if (!note || (note.isPrivate && note.by !== userId)) throw createError("Note not found", 404);
    if (note.by && note.by !== userId) throw createError("Only the person who wrote this note can change it", 403);
    return index;
  };

  const addNote = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const record = await loadRecord(req);
    const userId = req.user?.userId;
    const { title, content, category, isPrivate, tags } = req.body;

    const authorName = await formatUserName(userId);
    const history = record.notes_history || [];
    const entry = {
      id: randomUUID(),
      title: (title || "").trim(),
      content: content.trim(),
      category: category || "general",
      isPrivate: !!isPrivate,
      tags: Array.isArray(tags) ? tags.filter((t: unknown) => typeof t === "string" && t.trim()) : [],
      author: authorName,
      by: userId,
      at: new Date().toISOString(),
    };
    history.push(entry);

    const updateData: Record<string, unknown> = { notes_history: history, ...opts.extraFieldsOnWrite?.() };
    if (opts.mirrorToNotesField && !entry.isPrivate) updateData.notes = entry.content;
    await record.update(updateData);

    res.json({
      success: true,
      message: "Note added successfully",
      data: { notes_history: history },
    });
  });

  const updateNote = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const record = await loadRecord(req);
    const { title, content, category, isPrivate, tags } = req.body;

    const history = record.notes_history || [];
    const noteIndex = findOwnNote(history, req);

    const existing = history[noteIndex];
    history[noteIndex] = {
      ...existing,
      title: title !== undefined ? title.trim() : existing.title,
      content: content !== undefined ? content.trim() : existing.content,
      category: category !== undefined ? category : existing.category,
      isPrivate: isPrivate !== undefined ? !!isPrivate : existing.isPrivate,
      tags: Array.isArray(tags) ? tags.filter((t: unknown) => typeof t === "string" && t.trim()) : existing.tags,
      edited_at: new Date().toISOString(),
    };

    await record.update({ notes_history: history, ...refreshMirror(record, existing, history) });

    res.json({
      success: true,
      message: "Note updated successfully",
      data: { notes_history: history },
    });
  });

  const deleteNote = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const record = await loadRecord(req);

    const history = record.notes_history || [];
    const noteIndex = findOwnNote(history, req);

    const [removed] = history.splice(noteIndex, 1);
    await record.update({ notes_history: history, ...refreshMirror(record, removed, history) });

    res.json({
      success: true,
      message: "Note deleted successfully",
      data: { notes_history: history },
    });
  });

  const addAttachment = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const record = await loadRecord(req);
    const userId = req.user?.userId;
    const { name, document_type, valid_from, valid_to } = req.body;

    let url: string;
    let size: number | undefined;
    const file = req.file;
    if (file) {
      // Moves the file out of the temp upload dir into permanent storage
      // (S3, or the local documents dir) - storing the resulting key, not a
      // baked-in URL, so it can be resolved to a fresh link on every view
      // (S3 presigned URLs expire after an hour).
      const uploaded = await uploadDocument(file.path, file.filename, file.mimetype);
      url = uploaded.key;
      size = file.size;
    } else if (req.body.url) {
      await assertUsableFileReference(req.user, req.body.url);
      url = req.body.url;
    } else {
      throw createError("A file or url is required", 400);
    }

    const attachments = record.attachments || [];
    attachments.push({
      id: randomUUID(),
      url,
      name: name || file?.originalname || url,
      document_type: document_type || "OTHER",
      size,
      valid_from: valid_from || new Date().toISOString(),
      valid_to: valid_to || undefined,
      by: userId,
      at: new Date().toISOString(),
    });
    await record.update({ attachments, ...opts.extraFieldsOnWrite?.() });

    res.json({
      success: true,
      message: "Document uploaded successfully",
      data: { attachments },
    });
  });

  const deleteAttachment = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const record = await loadRecord(req);
    const { attachmentId } = req.params;

    const attachments = record.attachments || [];
    const index = attachments.findIndex((a) => a.id === attachmentId);
    if (index === -1) {
      throw createError("Attachment not found", 404);
    }

    attachments.splice(index, 1);
    await record.update({ attachments });

    res.json({
      success: true,
      message: "Attachment deleted successfully",
      data: { attachments },
    });
  });

  return { addNote, updateNote, deleteNote, addAttachment, deleteAttachment };
}
