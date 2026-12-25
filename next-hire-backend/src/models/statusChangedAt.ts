import { DataTypes, type Model, type ModelStatic } from "sequelize";

/** Since when a record has the status it has now. */
export const statusChangedAt = { type: DataTypes.DATE, allowNull: true };

/** Keeps `status_changed_at` right, whichever way the status changes. */
export const trackStatusChanges = (model: ModelStatic<Model>) =>
  model.addHook("beforeSave", (record: Model) => {
    if (record.isNewRecord || record.changed("status" as never)) {
      record.set("status_changed_at" as never, new Date() as never);
    }
  });
