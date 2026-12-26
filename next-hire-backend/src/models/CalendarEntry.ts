import { DataTypes, Model, Optional } from "sequelize";
import { sequelize } from "../config/database";
import { CalendarAccount } from "./CalendarAccount";

/** An interview in somebody's calendar. */
export interface CalendarEntryAttributes {
  /** Also the id of the event at Google, without the dashes. */
  id: string;
  /** Not a reference, because the entry has to be taken away after the interview is gone. */
  interview_id: string;
  account_id: string;
  /** The Google Meet link that was made with it. */
  link?: string | null;
  /** A fingerprint of what the calendar shows. Empty until it is there. */
  sent?: string | null;
  tries: number;
  try_again_at?: Date | null;
  created_at?: Date;
}

export class CalendarEntry
  extends Model<CalendarEntryAttributes, Optional<CalendarEntryAttributes, "id" | "tries">>
  implements CalendarEntryAttributes
{
  public id!: string;
  public interview_id!: string;
  public account_id!: string;
  public link?: string | null;
  public sent?: string | null;
  public tries!: number;
  public try_again_at?: Date | null;
  public readonly created_at!: Date;

  public account?: CalendarAccount;
}

CalendarEntry.init(
  {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    interview_id: { type: DataTypes.UUID, allowNull: false, unique: true },
    account_id: {
      type: DataTypes.UUID,
      allowNull: false,
      references: { model: CalendarAccount, key: "id" },
      onDelete: "CASCADE",
    },
    link: { type: DataTypes.STRING, allowNull: true },
    sent: { type: DataTypes.STRING(64), allowNull: true },
    tries: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    try_again_at: { type: DataTypes.DATE, allowNull: true },
  },
  {
    sequelize,
    modelName: "CalendarEntry",
    tableName: "calendar_entries",
    updatedAt: false,
    indexes: [{ fields: ["account_id"] }, { fields: ["try_again_at"] }],
  },
);
