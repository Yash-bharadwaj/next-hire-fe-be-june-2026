import { DataTypes, Model, Optional } from "sequelize";
import { sequelize } from "../config/database";
import { User } from "./User";

/** A message for one person, shown under the bell. */
export interface NotificationAttributes {
  id: string;
  user_id: string;
  title: string;
  /** What it is about: the kind of record, as in automations/catalogue.ts, and its id. */
  module: string;
  record_id: string;
  created_at?: Date;
}

export class Notification extends Model<NotificationAttributes, Optional<NotificationAttributes, "id">> {
  declare id: string;
  declare user_id: string;
  declare title: string;
  declare module: string;
  declare record_id: string;
  declare readonly created_at: Date;
}

Notification.init(
  {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    user_id: {
      type: DataTypes.UUID,
      allowNull: false,
      references: { model: User, key: "id" },
      onDelete: "CASCADE",
    },
    title: { type: DataTypes.STRING(500), allowNull: false },
    module: { type: DataTypes.STRING(40), allowNull: false },
    record_id: { type: DataTypes.UUID, allowNull: false },
  },
  {
    sequelize,
    modelName: "Notification",
    tableName: "notifications",
    updatedAt: false,
    indexes: [{ fields: ["user_id", "created_at"] }, { fields: ["record_id"] }],
  },
);
