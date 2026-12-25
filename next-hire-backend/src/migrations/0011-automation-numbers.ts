import { DataTypes } from "sequelize";
import { AutomationCounter, AutomationEvent, AutomationStep, sequelize } from "../models";
import { addColumnIfMissing, type Migration } from ".";

/** Numbers the rows that have none yet, the oldest first, and remembers the last one. */
const giveNumbers = async (name: AutomationCounter["name"], model: typeof AutomationEvent | typeof AutomationStep) => {
  const table = model.tableName;
  await sequelize.query(
    `UPDATE ${table} SET number = (
       SELECT COUNT(*) FROM ${table} AS earlier
       WHERE earlier.created_at < ${table}.created_at
         OR (earlier.created_at = ${table}.created_at AND earlier.id <= ${table}.id)
     ) WHERE number IS NULL`,
  );
  const last = Number((await (model as typeof AutomationStep).max("number")) ?? 0);
  await AutomationCounter.findOrCreate({ where: { name }, defaults: { name, value: last } });
};

/** Events and outputs with a number, and what their lists show. Only adds. */
export const automationNumbers: Migration = {
  id: "0011-automation-numbers",
  up: async () => {
    const number = { type: DataTypes.INTEGER };
    const text = { type: DataTypes.STRING };
    await addColumnIfMissing("automation_events", "number", number);
    await addColumnIfMissing("automation_events", "source", {
      type: DataTypes.STRING(20),
      allowNull: false,
      defaultValue: "app",
    });
    await addColumnIfMissing("automation_events", "event_type", { type: DataTypes.STRING(80) });
    await addColumnIfMissing("automation_events", "record_label", text);
    await addColumnIfMissing("automation_steps", "number", number);
    await addColumnIfMissing("automation_steps", "receiver", text);
    await addColumnIfMissing("automation_steps", "template", text);
    await AutomationCounter.sync();

    await giveNumbers("event", AutomationEvent);
    await giveNumbers("output", AutomationStep);
    // Adds the indexes that are missing.
    await AutomationEvent.sync();
    await AutomationStep.sync();
    // What an event was about is known where it started something.
    for (const column of ["event_type", "record_label"]) {
      await sequelize.query(
        `UPDATE automation_events SET ${column} = (
           SELECT MAX(${column}) FROM automation_runs WHERE event_id = automation_events.id
         ) WHERE ${column} IS NULL`,
      );
    }
  },
};
