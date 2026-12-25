import { DataTypes, Model, Optional } from "sequelize";
import { sequelize } from "../config/database";
import { Candidate } from "./Candidate";
import { Submission } from "./Submission";
import { User } from "./User";

/** What made the app send it: someone wrote it, an event did it, or it is about an interview. */
export const EMAIL_SOURCES = ["written", "event", "interview"] as const;
export type EmailSource = (typeof EMAIL_SOURCES)[number];

/** An email to a candidate, as it went out or as it failed to. */
export interface SentEmailAttributes {
  id: string;
  /** The recruiter in whose name it went out. */
  owner_id: string;
  candidate_id: string;
  submission_id?: string | null;
  /** The address at that time, because it can change. */
  receiver: string;
  receiver_name: string;
  subject: string;
  text: string;
  source: EmailSource;
  /** Empty when it went out. */
  problem?: string | null;
  is_starred: boolean;
  is_archived: boolean;
  created_at?: Date;
}

type WithDefaults = "id" | "is_starred" | "is_archived" | "created_at";

export class SentEmail
  extends Model<SentEmailAttributes, Optional<SentEmailAttributes, WithDefaults>>
  implements SentEmailAttributes
{
  public id!: string;
  public owner_id!: string;
  public candidate_id!: string;
  public submission_id?: string | null;
  public receiver!: string;
  public receiver_name!: string;
  public subject!: string;
  public text!: string;
  public source!: EmailSource;
  public problem?: string | null;
  public is_starred!: boolean;
  public is_archived!: boolean;
  public readonly created_at!: Date;
}

/** A new object each time, because Sequelize writes the name of the column into it. */
const flag = () => ({ type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false });

SentEmail.init(
  {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    owner_id: {
      type: DataTypes.UUID,
      allowNull: false,
      references: { model: User, key: "id" },
      onDelete: "CASCADE",
    },
    candidate_id: {
      type: DataTypes.UUID,
      allowNull: false,
      references: { model: Candidate, key: "id" },
      onDelete: "CASCADE",
    },
    submission_id: {
      type: DataTypes.UUID,
      allowNull: true,
      references: { model: Submission, key: "id" },
      onDelete: "SET NULL",
    },
    receiver: { type: DataTypes.STRING, allowNull: false },
    receiver_name: { type: DataTypes.STRING, allowNull: false },
    subject: { type: DataTypes.TEXT, allowNull: false },
    text: { type: DataTypes.TEXT, allowNull: false },
    source: { type: DataTypes.STRING(20), allowNull: false },
    problem: { type: DataTypes.STRING(40), allowNull: true },
    is_starred: flag(),
    is_archived: flag(),
  },
  {
    sequelize,
    modelName: "SentEmail",
    tableName: "sent_emails",
    updatedAt: false,
    indexes: [{ fields: ["owner_id", "created_at"] }, { fields: ["candidate_id"] }],
  },
);
