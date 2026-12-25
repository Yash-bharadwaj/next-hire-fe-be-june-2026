import type { InstanceDestroyOptions, Model, SaveOptions, Transaction } from "sequelize";
import { AutomationEvent, sequelize } from "../models";
import { automationOwnersWhoSee } from "./access";
import { currentActor } from "./actor";
import { MODULES, ownFields, plainFields, type ModuleKey } from "./catalogue";
import { wakeEngine } from "./engine";
import type { RecordedChanges } from "./types";

/**
 * Records every change to the records in the catalogue, wherever in the app it
 * is made. The event is saved in the same transaction as the change: either
 * both are stored or neither. A save without a transaction gets one here.
 *
 * It works on `save` and `destroy` of a record, which `create` and `update` of
 * a record go through. Changing many rows at once, as in `Job.update(values, {
 * where })` or `bulkCreate`, passes by it, so don't use those on these records.
 */

const withTransaction = <Result>(
  given: Transaction | null | undefined,
  work: (transaction: Transaction) => Promise<Result>,
) => (given ? work(given) : sequelize.transaction(work));

const isSame = (one: unknown, other: unknown) => JSON.stringify(one) === JSON.stringify(other);

const store = async (
  transaction: Transaction,
  event: Pick<AutomationEvent, "module" | "action" | "record_id" | "changes" | "snapshot"> & { visible_to?: string[] },
) => {
  const actor = currentActor();
  await AutomationEvent.create(
    { ...event, actor_id: actor?.userId, chain: actor?.chain, source: actor?.source },
    { transaction },
  );
  // Outside the transaction the event only exists once it is committed.
  const outermost = (transaction as Transaction & { parent?: Transaction }).parent ?? transaction;
  outermost.afterCommit(() => void wakeEngine());
};

const recordModule = (key: ModuleKey) => {
  const { model, keptWhenDeleted } = MODULES[key];
  const names = ownFields(key).map(({ name }) => name);
  const { save, destroy } = model.prototype;

  /** All fields after a save. A record that was loaded in part is read again. */
  const snapshotOf = async (record: Model, transaction: Transaction) => {
    const isComplete = names.every((name) => record.getDataValue(name as never) !== undefined);
    const whole = isComplete
      ? record
      : ((await model.findByPk(record.get("id") as string, { attributes: names, transaction })) ?? record);
    return plainFields(key, (name) => whole.get(name));
  };

  model.prototype.save = async function (this: Model, options: SaveOptions = {}) {
    const isNew = this.isNewRecord;
    const changed = this.changed() || [];
    // Sorting out most saves here: a new password, a note or an AI score is no event.
    if (!isNew && !names.some((name) => changed.includes(name as never))) return save.call(this, options);

    const before = plainFields(key, (name) => (isNew ? null : this.previous(name as never)));
    return withTransaction(options.transaction, async (transaction) => {
      const saved = await save.call(this, { ...options, transaction });
      const snapshot = await snapshotOf(this, transaction);
      const changes: RecordedChanges = {};
      if (!isNew) {
        names
          .filter((name) => changed.includes(name as never) && !isSame(before[name], snapshot[name]))
          .forEach((name) => (changes[name] = { from: before[name], to: snapshot[name] }));
        if (Object.keys(changes).length === 0) return saved;
      }
      const record_id = this.get("id") as string;
      await store(transaction, { module: key, action: isNew ? "created" : "updated", record_id, changes, snapshot });
      return saved;
    });
  };

  model.prototype.destroy = async function (this: Model, options: InstanceDestroyOptions = {}) {
    const record_id = this.get("id") as string;
    // Read before the record is gone, and before this holds the database.
    const visible_to = await automationOwnersWhoSee(key, record_id);
    return withTransaction(options.transaction, async (transaction) => {
      const whole = await snapshotOf(this, transaction);
      const snapshot = keptWhenDeleted ? Object.fromEntries(keptWhenDeleted.map((name) => [name, whole[name]])) : whole;
      await destroy.call(this, { ...options, transaction });
      await store(transaction, { module: key, action: "deleted", record_id, changes: {}, snapshot, visible_to });
    });
  };
};

let isRecording = false;

export const startRecording = () => {
  if (isRecording) return;
  isRecording = true;
  (Object.keys(MODULES) as ModuleKey[]).forEach(recordModule);
};
