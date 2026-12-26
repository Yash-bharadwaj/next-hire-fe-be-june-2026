import { permissionFor } from "./permissionList";
import { hasPermission, type RecordRule } from "./records";
import type { Viewer } from "./viewer";
import { RULES, type Audience, type RuleName } from "./rules";

type Sent = Record<string, unknown> & { id: string };
type NamedRule = [name: RuleName, rule: RecordRule];

const entries = Object.entries(RULES) as [RuleName, Audience][];

entries.forEach(([name, audience]) => {
  if (typeof audience !== "string" && "roles" in audience) audience.permission = permissionFor(name);
});

/** Whether a rule admits this person at all. One about records also takes the right record. */
export const mayUse = (viewer: Viewer, name: RuleName): boolean => {
  const audience: Audience = RULES[name];
  if (typeof audience === "string") return true;
  const roles = "roles" in audience ? audience.roles : audience;
  return roles.includes(viewer.role) && hasPermission(viewer, permissionFor(name));
};

export const rulesFor = (viewer: Viewer): RuleName[] =>
  entries.filter(([name]) => mayUse(viewer, name)).map(([name]) => name);

/** Rules about reading. */
const READS = /\.(view|openAsStaff|listOfJob)$/;

/** The rules about each kind of record, by the names that kind has in responses. */
const RULES_BY_NAME = new Map<string, NamedRule[]>();
entries.forEach(([name, audience]) => {
  // Whoever is sent a record may see it, so there is nothing to tell about that.
  if (typeof audience === "string" || !("roles" in audience) || READS.test(name)) return;
  audience.sentAs.forEach((key) => RULES_BY_NAME.set(key, [...(RULES_BY_NAME.get(key) ?? []), [name, audience]]));
});

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isRecord = (value: unknown): value is Sent => isObject(value) && typeof value.id === "string";
const toPlain = (value: unknown): unknown =>
  isObject(value) && typeof value.toJSON === "function" ? value.toJSON() : value;

/** Adds to these records, all of one kind, the names of the rules that let this person act on them. */
const withMay = async (records: unknown[], rules: NamedRule[], viewer: Viewer): Promise<unknown[]> => {
  const plain = records.map(toPlain);
  const ids = plain.filter(isRecord).map(({ id }) => id);
  if (ids.length === 0) return plain;
  const loaded = new Map((await rules[0][1].load(ids)).map((record) => [record.id, record]));
  return plain.map((record) => {
    const found = isRecord(record) && loaded.get(record.id);
    if (!found) return record;
    return { ...record, may: rules.filter(([, rule]) => rule.belongs(viewer, found)).map(([name]) => name) };
  });
};

const addTo = async (holder: Record<string, unknown>, viewer: Viewer, deeper: boolean) => {
  const added = await Promise.all(
    Object.entries(holder).map(async ([key, value]) => {
      const rules = (RULES_BY_NAME.get(key) ?? []).filter(([, { roles }]) => roles.includes(viewer.role));
      const isList = Array.isArray(value);
      let result = value;
      if (rules.length > 0) {
        const records = await withMay(isList ? value : [value], rules, viewer);
        result = isList ? records : records[0];
      }
      // One record's page also has buttons about what it belongs to, such as the job of a submission.
      if (deeper && !isList && isRecord(toPlain(result))) {
        result = await addTo(toPlain(result) as Sent, viewer, false);
      }
      return [key, result] as const;
    }),
  );
  return Object.fromEntries(added);
};

/**
 * Tells the app what this person may do with each record in a response, as
 * `may: ["job.manage", "job.delete"]`. Records are recognised by their name in
 * `data` ("job", "jobs"), so no route has to ask for it.
 */
export const addPermissions = async (body: Record<string, unknown>, viewer?: Viewer) => {
  const data = toPlain(body.data);
  return viewer && isObject(data) ? { ...body, data: await addTo(data, viewer, true) } : body;
};
