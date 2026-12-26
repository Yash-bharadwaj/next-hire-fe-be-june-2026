import { DataTypes, Model, Optional } from "sequelize";
import { sequelize } from "../config/database";
import { User } from "./User";

/** The Google Calendar that a recruiter lets the app work with. One per person. */
export interface CalendarAccountAttributes {
  id: string;
  user_id: string;
  /** Which Google account it is, for the person to recognise. */
  email: string;
  /** Lets us in, encrypted. Empty once the person disconnected it, or Google ended it. */
  refresh_token?: string | null;
  /** Why it doesn't work at the moment. */
  problem?: string | null;
  last_used_at?: Date | null;
  created_at?: Date;
  updated_at?: Date;
}

export class CalendarAccount
  extends Model<CalendarAccountAttributes, Optional<CalendarAccountAttributes, "id">>
  implements CalendarAccountAttributes
{
  public id!: string;
  public user_id!: string;
  public email!: string;
  public refresh_token?: string | null;
  public problem?: string | null;
  public last_used_at?: Date | null;
  public readonly created_at!: Date;
  public readonly updated_at!: Date;
}

CalendarAccount.init(
  {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    user_id: {
      type: DataTypes.UUID,
      allowNull: false,
      unique: true,
      references: { model: User, key: "id" },
      onDelete: "CASCADE",
    },
    email: { type: DataTypes.STRING, allowNull: false },
    refresh_token: { type: DataTypes.TEXT, allowNull: true },
    problem: { type: DataTypes.STRING(40), allowNull: true },
    last_used_at: { type: DataTypes.DATE, allowNull: true },
  },
  { sequelize, modelName: "CalendarAccount", tableName: "calendar_accounts" },
);
