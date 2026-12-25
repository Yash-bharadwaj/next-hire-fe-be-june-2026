import { DataTypes, Model, Optional } from "sequelize";
import { sequelize } from "../config/database";
import { Job } from "./Job";
import { User } from "./User";

/** A job someone marked to come back to. */
export interface SavedJobAttributes {
  id: string;
  user_id: string;
  job_id: string;
  created_at?: Date;
}

export class SavedJob
  extends Model<SavedJobAttributes, Optional<SavedJobAttributes, "id" | "created_at">>
  implements SavedJobAttributes
{
  public id!: string;
  public user_id!: string;
  public job_id!: string;
  public readonly created_at!: Date;
}

SavedJob.init(
  {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    user_id: {
      type: DataTypes.UUID,
      allowNull: false,
      references: { model: User, key: "id" },
      onDelete: "CASCADE",
    },
    job_id: {
      type: DataTypes.UUID,
      allowNull: false,
      references: { model: Job, key: "id" },
      onDelete: "CASCADE",
    },
  },
  {
    sequelize,
    modelName: "SavedJob",
    tableName: "saved_jobs",
    updatedAt: false,
    indexes: [{ unique: true, fields: ["user_id", "job_id"] }, { fields: ["job_id"] }],
  },
);
