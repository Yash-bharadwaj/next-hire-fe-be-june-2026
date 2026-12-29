import type { Includeable, Model, ModelStatic } from "sequelize";
import { createError } from "../middleware/errorHandler";
import { searchAny } from "../utils/listQuery";
import { maySee, contextFor } from "./access";
import { type EventDefinition, findEvent, labelOf, MODULES, ownFields, plainFields, type ModuleKey } from "./catalogue";
import { buildContext } from "./context";
import type { AutomationContext, RecordedChanges } from "./types";

/** How many records are read at a time, and at most, to find some that this person may see. */
const AT_ONCE = 25;
const AT_MOST = 200;

/** What a record is found by, with the association that leads to it. */
const NAMED_BY: Partial<Record<ModuleKey, string[]>> = {
  job: ["title", "job_id"],
  candidate: ["first_name", "last_name"],
  client: ["name"],
  task: ["title"],
  ticket: ["title", "ticket_number"],
};

/** "submission.candidate.first_name", for every name that shows in the label of a record. */
const namePaths = (key: ModuleKey): string[] =>
  NAMED_BY[key] ??
  (Object.keys(MODULES[key].parents) as ModuleKey[]).flatMap((parent) =>
    namePaths(parent).map((path) => `${parent}.${path}`),
  );

const parentsOf = (key: ModuleKey): Includeable[] =>
  NAMED_BY[key]
    ? []
    : (Object.keys(MODULES[key].parents) as ModuleKey[]).map((parent) => ({
        model: MODULES[parent].model as ModelStatic<Model>,
        as: parent,
        attributes: ["id", ...(NAMED_BY[parent] ?? [])],
        include: parentsOf(parent),
      }));

/** The record and all it belongs to, side by side, as `labelOf` reads them. */
const partsOf = (key: ModuleKey, record: Record<string, unknown>): Record<string, Record<string, unknown>> => ({
  [key]: record,
  ...Object.assign(
    {},
    ...(Object.keys(MODULES[key].parents) as ModuleKey[])
      .filter((parent) => record[parent])
      .map((parent) => partsOf(parent, record[parent] as Record<string, unknown>)),
  ),
});

/** The newest records of this kind that this person may see, by name. */
export const findRecords = async (userId: string, module: ModuleKey, search: string, limit: number) => {
  const found: { id: string; label: string }[] = [];
  for (let offset = 0; offset < AT_MOST && found.length < limit; offset += AT_ONCE) {
    const records = await MODULES[module].model.findAll({
      where: search ? searchAny(search, namePaths(module)) : {},
      include: parentsOf(module),
      order: [
        ["created_at", "DESC"],
        ["id", "ASC"],
      ],
      limit: AT_ONCE,
      offset,
      subQuery: false,
    });
    const isSeen = await Promise.all(records.map((record) => maySee(userId, module, record.get("id") as string)));
    records
      .filter((_record, index) => isSeen[index])
      .forEach((record) => {
        const plain = record.get({ plain: true }) as Record<string, unknown>;
        found.push({ id: String(plain.id), label: labelOf(module, partsOf(module, plain)) });
      });
    if (records.length < AT_ONCE) break;
  }
  return found.slice(0, limit);
};

/** This record, or the newest that this person may see. */
export const readRecord = async (userId: string, module: ModuleKey, recordId?: string) => {
  const { model, label } = MODULES[module];
  if (recordId && !(await maySee(userId, module, recordId))) throw createError("You can't use this record", 403);
  const id = recordId ?? (await findRecords(userId, module, "", 1))[0]?.id;
  const record = id && (await model.findByPk(id));
  if (!record) throw createError(`There is no record to use yet. Add a ${label.toLowerCase()} first.`, 409);
  return { id, snapshot: plainFields(module, (name) => record.get(name)) };
};

export interface SampleEvent {
  module: ModuleKey;
  action: NonNullable<EventDefinition["action"]> | "timed";
  record_id: string;
  snapshot: Record<string, unknown>;
  changes: RecordedChanges;
  context: AutomationContext;
}

/** Other values than the record has, by the path of their field, such as "job.priority". */
export type OtherValues = Record<string, unknown>;

/** A record as if the event had just happened to it, whatever the record says now. */
export const sampleEvent = async (
  userId: string,
  eventType: string,
  { recordId, values = {} }: { recordId?: string; values?: OtherValues } = {},
): Promise<SampleEvent> => {
  const event = await findEvent(eventType);
  if (!event) throw createError("This trigger no longer exists. Choose another one.", 400);
  const { module } = event;
  const action = event.time ? "timed" : (event.action ?? "updated");
  const { id, snapshot: before } = await readRecord(userId, module, recordId);

  const snapshot = { ...before };
  ownFields(module).forEach(({ name }) => {
    const path = `${module}.${name}`;
    if (path in values) snapshot[name] = values[path];
  });
  // "Is hired" stays about someone who is hired.
  if (event.field && event.to && !event.to.includes(String(snapshot[event.field]))) snapshot[event.field] = event.to[0];
  const changes: RecordedChanges = {};
  if (action === "updated") {
    ownFields(module)
      .filter(({ name }) => name === event.field || JSON.stringify(before[name]) !== JSON.stringify(snapshot[name]))
      .forEach(({ name }) => (changes[name] = { from: before[name], to: snapshot[name] }));
  }
  const own = event.field && changes[event.field];
  if (own) {
    if (event.from !== undefined) own.from = event.from;
    else if (JSON.stringify(own.from) === JSON.stringify(own.to)) own.from = event.to ? null : own.from;
  }

  const context = await contextFor(userId, await buildContext(module, id, snapshot, changes));
  // Those of the record itself are in there already.
  const isOwn = (path: string) => path.startsWith(`${module}.`) && path.split(".")[1] in snapshot;
  Object.entries(values)
    .filter(([path]) => !isOwn(path))
    .forEach(([path, value]) => {
      const [part, name] = path.split(".");
      if (context[part]) context[part][name] = value;
    });
  return { module, action, record_id: id, snapshot, changes, context };
};

/** What fills a template in its preview. */
export const sampleSource = async (userId: string, module: ModuleKey, timeZone?: string) => {
  const { id, snapshot } = await readRecord(userId, module);
  const context = await contextFor(userId, await buildContext(module, id, snapshot, {}));
  return { module, recordId: id, context, timeZone };
};
