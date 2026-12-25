import { createError } from "../middleware/errorHandler";
import { maySee } from "./access";
import { findEvent, MODULES, plainFields, type ModuleKey } from "./catalogue";
import { buildContext } from "./context";
import type { RecordedChanges } from "./types";

const NEWEST = 25;

/** The newest record of this kind that this person may see. */
const newestRecord = async (userId: string, module: ModuleKey) => {
  const { model, label } = MODULES[module];
  const newest = await model.findAll({ order: [["created_at", "DESC"]], limit: NEWEST });
  for (const record of newest) {
    const id = record.get("id") as string;
    if (await maySee(userId, module, id)) return { id, snapshot: plainFields(module, (name) => record.get(name)) };
  }
  throw createError(`A test needs a real record. Add a ${label.toLowerCase()} first.`, 409);
};

/** The newest record this person may see, as if the event had just happened to it. */
export const sampleEvent = async (userId: string, eventType: string) => {
  const event = await findEvent(eventType);
  if (!event) throw createError("This event no longer exists. Choose another one.", 400);
  const { id, snapshot } = await newestRecord(userId, event.module);
  const changes: RecordedChanges = {};
  if (event.field) {
    const now = snapshot[event.field];
    snapshot[event.field] = event.to?.[0] ?? now;
    const from = event.from ?? (event.to?.includes(String(now)) ? null : now);
    changes[event.field] = { from, to: snapshot[event.field] };
  }
  return { module: event.module, record_id: id, snapshot, changes };
};

/** What fills a template in its preview. */
export const sampleSource = async (userId: string, module: ModuleKey, timeZone?: string) => {
  const { id, snapshot } = await newestRecord(userId, module);
  return { module, recordId: id, context: await buildContext(module, id, snapshot, {}), timeZone };
};
