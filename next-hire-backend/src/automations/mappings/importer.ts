import type { Request } from "express";
import { ValidationError, type Model } from "sequelize";
import { createError } from "../../middleware/errorHandler";
import { type AutomationTemplate, ImportedRecord, sequelize } from "../../models";
import { reasonOf } from "../../models/fieldRules";
import { unknownPassword } from "../../services/newRecords";
import { logger } from "../../utils/logger";
import { maySee } from "../access";
import { MODULES } from "../catalogue";
import type { MappingContent } from "../types";
import { convert, inOurWords, theirValueFor } from "./convert";
import { findTarget, type Target, type TargetField } from "./targets";
import { parseJson, recordsOf, valueAt, type FlatRecord } from "./theirs";

/** More would keep the person waiting without a sign. */
const MAX_RECORDS = 500;

export interface ImportedField {
  name: string;
  label: string;
  /** As a person reads it. Null: there is nothing to put here. */
  value: string | null;
  problem?: string;
  /** It can't be left empty, and it is. */
  is_missing?: true;
  /** The source had nothing here, so the mapping's own text is used, or what follows from the other fields. */
  is_instead?: true;
}

/** What becomes of one of their records. */
export interface Outcome {
  values: Record<string, unknown>;
  fields: ImportedField[];
  /** Whether it can be saved. */
  isComplete: boolean;
}

const inWords = ({ type }: TargetField, value: unknown): string => {
  if (type === "yes_no") return value ? "Yes" : "No";
  if (type === "choice") return inOurWords(String(value));
  if (type === "date") return String(value).slice(0, 10);
  if (type === "number") return Number(value).toLocaleString("en-US");
  return Array.isArray(value) ? value.join(", ") : String(value);
};

/** The app's own checks for a new record, by the field they are about. */
const checkRules = async ({ rules }: Target, values: Record<string, unknown>) => {
  const request = { body: { ...values } } as Request;
  const found = new Map<string, string>();
  for (const rule of rules) {
    const result = await rule.run(request);
    for (const { msg, ...error } of result.array()) {
      const name = error.type === "field" ? error.path : "";
      if (!found.has(name)) found.set(name, String(msg));
    }
  }
  return found;
};

/** One of their records as one of ours, with what is wrong with it. Nothing is saved. */
export const readRecord = async (target: Target, { fields }: MappingContent, record: FlatRecord): Promise<Outcome> => {
  const read: Record<string, unknown> = {};
  const problems = new Map<string, string>();
  const instead = new Set<string>();
  for (const mapped of fields) {
    const field = target.fields.find(({ name }) => name === mapped.name);
    const theirs = field && theirValueFor(mapped, record);
    if (!field || theirs === null || theirs === undefined) continue;
    const converted = convert(field, theirs);
    if ("problem" in converted) problems.set(field.name, converted.problem);
    else read[field.name] = converted.value;
    if (mapped.text && mapped.otherwise && theirValueFor({ ...mapped, otherwise: undefined }, record) === null) {
      instead.add(field.name);
    }
  }
  const values = (await target.finish?.(read)) ?? read;
  // Such as the country, from "Pune, India".
  const workedOut = Object.keys(values).filter((name) => values[name] !== undefined && read[name] === undefined);
  workedOut.filter((name) => !problems.has(name)).forEach((name) => instead.add(name));
  // What is worked out counts, so that a preview shows what will be saved.
  const shown = { ...read, ...values };
  const missing = new Set<string>();
  for (const { name, label, isRequired } of target.fields) {
    if (!isRequired || read[name] !== undefined || problems.has(name)) continue;
    problems.set(name, `${label} is needed`);
    missing.add(name);
  }
  const found = await checkRules(target, values);
  target.fields.forEach(({ name }) => {
    const problem = found.get(name);
    if (problem && !problems.has(name)) problems.set(name, problem);
  });
  return {
    values,
    fields: target.fields
      .filter(({ name }) => problems.has(name) || instead.has(name) || fields.some((mapped) => mapped.name === name))
      .map((field) => ({
        name: field.name,
        label: field.label,
        value: shown[field.name] === undefined ? null : inWords(field, shown[field.name]),
        ...(problems.has(field.name) && { problem: problems.get(field.name) }),
        ...(missing.has(field.name) && { is_missing: true as const }),
        ...(instead.has(field.name) && { is_instead: true as const }),
      })),
    isComplete: problems.size === 0,
  };
};

export type RowStatus = "new" | "changed" | "same" | "problem";

interface Row {
  /** Where it is in the file, from 1. */
  row: number;
  /** Their number for it. */
  key?: string;
  label: string;
  status: RowStatus;
  problems: { label: string; text: string }[];
  /** Our fields that get another value. */
  changes: string[];
  /** Our fields that somebody changed here since, so the file leaves them alone. */
  kept: string[];
  /** Fields that the source had nothing for, with what is used, such as "Location: Remote". */
  filled_in: string[];
  record_id?: string;
}

type PlannedRow = Row & {
  /** What will be saved, and all that the file says. */
  taken: Record<string, unknown>;
  values: Record<string, unknown>;
  known?: ImportedRecord;
  record?: Model;
};

const isSame = (one: unknown, other: unknown, { type }: TargetField) => {
  const plain = (value: unknown) => {
    if (value === null || value === undefined || value === "") return null;
    if (type === "date") return new Date(value as string).toISOString().slice(0, 10);
    return type === "number" ? Number(value) : value;
  };
  return JSON.stringify(plain(one)) === JSON.stringify(plain(other));
};

const labelFor = ({ module }: Target, values: Record<string, unknown>) =>
  (module === "candidate" ? [values.first_name, values.last_name].filter(Boolean).join(" ") : values.title) as string;

/** Works out for every record in a file what would happen to it. */
const planRows = async (template: AutomationTemplate, text: unknown, replacesEdits: boolean) => {
  const target = findTarget(template.module);
  if (!target) throw createError("This mapping can't bring data in", 409);
  const content = template.content as MappingContent;
  const records = recordsOf(parseJson(text), content.theirs?.list ?? "");
  if (records.length > MAX_RECORDS) {
    throw createError(`This file has ${records.length} records. Import up to ${MAX_RECORDS} at a time.`, 400);
  }
  const { model } = MODULES[target.module];
  const known = new Map(
    (await ImportedRecord.findAll({ where: { template_id: template.id } })).map((one) => [one.their_key, one]),
  );
  const seen = new Map<string, number>();
  const rows: PlannedRow[] = [];
  for (const [index, record] of records.entries()) {
    const { values, fields } = await readRecord(target, content, record);
    const problems = fields.flatMap(({ label, problem }) => (problem ? [{ label, text: problem }] : []));
    const row: PlannedRow = {
      row: index + 1,
      label: labelFor(target, values) || `Record ${index + 1}`,
      status: "new",
      problems,
      changes: [],
      kept: [],
      filled_in: fields.flatMap(({ label, value, is_instead }) => (is_instead ? [`${label}: ${value}`] : [])),
      values,
      taken: values,
    };
    rows.push(row);

    // A candidate is the same person whichever file they are in.
    const theirs = content.key ? valueAt(record, content.key) : (values.email ?? null);
    const key = theirs === null ? undefined : String(theirs).trim().toLowerCase().slice(0, 250) || undefined;
    if (content.key && !key) problems.push({ label: "Unique ID", text: `There is nothing under "${content.key}"` });
    if (key) {
      row.key = String(theirs).trim();
      const earlier = seen.get(key);
      if (earlier) problems.push({ label: "Unique ID", text: `Record ${earlier} of this file has the same one` });
      else seen.set(key, row.row);
      row.known = known.get(key);
      row.record = row.known && ((await model.findByPk(row.known.record_id)) ?? undefined);
    }
    if (row.record) {
      row.record_id = row.record.get("id") as string;
      const current = row.record;
      const before = row.known?.brought_in;
      const different = target.update
        ? target.fields.filter(
            ({ name, ...field }) =>
              values[name] !== undefined && !isSame(current.get(name), values[name], { name, ...field }),
          )
        : [];
      // It isn't what the last file said, so somebody changed it here.
      const isEdited = (field: TargetField) =>
        !replacesEdits &&
        !!before &&
        field.name in before &&
        !isSame(current.get(field.name), before[field.name], field);
      const kept = different.filter(isEdited);
      row.kept = kept.map(({ label }) => label);
      row.changes = different.filter((field) => !kept.includes(field)).map(({ label }) => label);
      row.taken = Object.fromEntries(
        Object.entries(values).filter(([name]) => !kept.some((field) => field.name === name)),
      );
      row.status = row.changes.length ? "changed" : "same";
    } else if (target.findSame && values.email) {
      const same = await target.findSame(values);
      if (same) Object.assign(row, { record_id: same, status: "same" });
      else if (same === "")
        problems.push({ label: "Email", text: "This address already belongs to somebody else's account" });
    }
    if (problems.length) row.status = "problem";
  }
  return { target, rows };
};

const shown = ({ values: _values, taken: _taken, known: _known, record: _record, ...row }: PlannedRow): Row => row;

/** What a file would add and change. Nothing is saved. */
export const checkFile = async (template: AutomationTemplate, text: unknown, replacesEdits = false): Promise<Row[]> =>
  (await planRows(template, text, replacesEdits)).rows.map(shown);

/** Adds and changes the records of a file that have no problem, each on its own: one that fails holds up no other. */
export const bringIn = async (template: AutomationTemplate, text: unknown, replacesEdits = false): Promise<Row[]> => {
  const userId = template.created_by;
  const { target, rows } = await planRows(template, text, replacesEdits);
  // Nobody ever learns it. Making one for each would take minutes.
  const password = target.module === "candidate" ? await unknownPassword() : undefined;

  for (const row of rows) {
    if (row.status !== "new" && row.status !== "changed") continue;
    try {
      if (row.record && !(await maySee(userId, target.module, row.record_id!))) {
        throw createError("You can't change this one any more", 403);
      }
      await sequelize.transaction(async (transaction) => {
        if (row.record) {
          await target.update!(row.record, row.taken, transaction);
          await row.known!.update({ brought_in: { ...row.known!.brought_in, ...row.values } }, { transaction });
        } else {
          const record = await target.create(userId, row.values, { password, transaction });
          row.record_id = record.get("id") as string;
        }
        if (!row.key || row.known?.record_id === row.record_id) return;
        // One that was deleted here and comes again is a new record under the same number.
        await row.known?.destroy({ transaction });
        await ImportedRecord.create(
          {
            template_id: template.id,
            their_key: row.key.toLowerCase().slice(0, 250),
            record_id: row.record_id!,
            brought_in: row.values,
          },
          { transaction },
        );
      });
    } catch (error) {
      const { statusCode, message } = error as Error & { statusCode?: number };
      const reason = error instanceof ValidationError ? reasonOf(error) : statusCode && message;
      if (!reason) logger.error("A record from a file could not be saved:", error);
      if (!row.record) row.record_id = undefined;
      Object.assign(row, { status: "problem" });
      row.problems.push({ label: "Saving", text: reason || "It could not be saved. Try it again" });
    }
  }
  return rows.map(shown);
};
