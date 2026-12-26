import { DataTypes, Model, Optional } from "sequelize";
import { sequelize } from "../config/database";
import { User } from "./User";

/** The private address at which someone's own calendar reads their interviews. One per person. */
export interface CalendarLinkAttributes {
  id: string;
  user_id: string;
  /** The secret end of the address: encrypted to show it to its owner, and hashed to find it. */
  key: string;
  key_hash: string;
  /** When a calendar last read it. Empty until one does. */
  last_read_at?: Date | null;
  /** Since when one reads it without a long break. */
  read_since?: Date | null;
  created_at?: Date;
  updated_at?: Date;
}

export class CalendarLink
  extends Model<CalendarLinkAttributes, Optional<CalendarLinkAttributes, "id">>
  implements CalendarLinkAttributes
{
  public id!: string;
  public user_id!: string;
  public key!: string;
  public key_hash!: string;
  public last_read_at?: Date | null;
  public read_since?: Date | null;
  public readonly created_at!: Date;
  public readonly updated_at!: Date;
}

CalendarLink.init(
  {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    user_id: {
      type: DataTypes.UUID,
      allowNull: false,
      unique: true,
      references: { model: User, key: "id" },
      onDelete: "CASCADE",
    },
    key: { type: DataTypes.TEXT, allowNull: false },
    key_hash: { type: DataTypes.STRING(64), allowNull: false, unique: true },
    last_read_at: { type: DataTypes.DATE, allowNull: true },
    read_since: { type: DataTypes.DATE, allowNull: true },
  },
  { sequelize, modelName: "CalendarLink", tableName: "calendar_links" },
);
