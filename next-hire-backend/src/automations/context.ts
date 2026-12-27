import { appUrl } from "../utils/appUrl";
import { MODULES, findField, plainFields, type ModuleField, type ModuleKey } from "./catalogue";
import type { AutomationContext, Condition, RecordedChanges, Timing } from "./types";

/** The record's own fields as they were, with those of what it belongs to as they are now. */
export const buildContext = async (
  module: ModuleKey,
  recordId: string,
  snapshot: Record<string, unknown>,
  changes: RecordedChanges,
  timing?: Timing | null,
): Promise<AutomationContext> => {
  const parts: Record<string, Record<string, unknown>> = {
    [module]: { id: recordId, ...snapshot, ...(await MODULES[module].readElsewhere?.(recordId)) },
  };

  const addParents = async (key: ModuleKey, id: string): Promise<void> => {
    const parents = Object.entries(MODULES[key].parents) as [ModuleKey, string][];
    if (parents.length === 0) return;
    const links = await MODULES[key].model.findByPk(id, { attributes: parents.map(([, column]) => column) });
    await Promise.all(
      parents.map(async ([parent, column]) => {
        const parentId = links?.get(column) as string | undefined;
        const record = parentId && (await MODULES[parent].model.findByPk(parentId));
        if (!record) return;
        parts[parent] = {
          id: parentId,
          ...plainFields(parent, (name) => record.get(name)),
          ...(await MODULES[parent].readElsewhere?.(parentId)),
        };
        await addParents(parent, parentId);
      }),
    );
  };
  await addParents(module, recordId);
  // The app knows which page belongs to a record of this kind.
  const record = { link: `${appUrl()}/dashboard/open/${module}/${recordId}` };
  return withTiming({ ...parts, record, changes } as AutomationContext, timing);
};

/** With the time that was chosen for an event such as "1 day before an interview". */
export const withTiming = (context: AutomationContext, timing?: Timing | null) =>
  ({ ...context, ...(timing && { timing }) }) as AutomationContext;

/** Leaves out the private fields that weren't asked for, also among the changes. */
export const withoutPrivate = (module: ModuleKey, context: AutomationContext, include: string[] = []) => {
  const maySend = (path: string) => !findField(module, path)?.isPrivate || include.includes(path);
  // What another receiver answered stays between them and us.
  const { changes, answer: _answer, ...parts } = context;
  return {
    ...Object.fromEntries(
      Object.entries(parts).map(([key, fields]) => [
        key,
        Object.fromEntries(Object.entries(fields).filter(([name]) => maySend(`${key}.${name}`))),
      ]),
    ),
    changes: Object.fromEntries(Object.entries(changes).filter(([name]) => maySend(`${module}.${name}`))),
  };
};

const isEmpty = (value: unknown) =>
  value === null || value === undefined || value === "" || (Array.isArray(value) && value.length === 0);
const lower = (value: unknown) => String(value).trim().toLowerCase();

const placeParts = (value: unknown) =>
  lower(value)
    .split(/\s*,\s*/)
    .filter(Boolean);
/** A job in "Hyderabad, Telangana, India" is in Hyderabad, in Telangana and in India. */
const isIn = (actual: unknown, wanted: unknown) => {
  const parts = placeParts(actual);
  return placeParts(wanted).every((part) => parts.includes(part));
};

const isMet = ({ operator, value }: Condition, actual: unknown, field?: ModuleField): boolean => {
  if (operator === "is_empty") return isEmpty(actual);
  if (operator === "is_not_empty") return !isEmpty(actual);
  // Nothing known is "not" everything, but neither more, less, before nor after.
  if (isEmpty(actual)) return operator === "is_not" || operator === "not_contains";

  const contains = () =>
    Array.isArray(actual)
      ? actual.some((entry) => lower(entry) === lower(value))
      : lower(actual).includes(lower(value));
  const isSame = () => {
    if (field?.type === "number") return Number(actual) === Number(value);
    return field?.isPlace ? isIn(actual, value) : lower(actual) === lower(value);
  };
  const compare = () =>
    field?.type === "date" ? Date.parse(String(actual)) - Date.parse(String(value)) : Number(actual) - Number(value);
  switch (operator) {
    case "is":
      return isSame();
    case "is_not":
      return !isSame();
    case "contains":
      return contains();
    case "not_contains":
      return !contains();
    case "more_than":
    case "after":
      return compare() > 0;
    case "less_than":
    case "before":
      return compare() < 0;
  }
};

/** Looks at every condition, also after the first that fails, so that a run can show them all. */
export const checkConditions = (
  module: ModuleKey,
  { conditions, match }: { conditions: Condition[]; match: "all" | "any" },
  context: AutomationContext,
) => {
  const checks = conditions.map((condition) => {
    const [part, name] = condition.field.split(".");
    const actual = context[part]?.[name] ?? null;
    return { condition, actual, met: isMet(condition, actual, findField(module, condition.field)) };
  });
  const met = checks.length === 0 || (match === "any" ? checks.some((check) => check.met) : checks.every((c) => c.met));
  return { checks, met };
};
