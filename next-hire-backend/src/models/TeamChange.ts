import { DataTypes, Model, Optional } from "sequelize";
import { sequelize } from "../config/database";
import { User } from "./User";

/** One entry in the history of a person in the team. Names are kept as they were at that moment. */
export interface TeamChangeAttributes {
  id: string;
  user_id: string;
  /** Who did it. Empty when the app did, such as when someone accepts their invitation. */
  actor_id?: string | null;
  actor_name?: string | null;
  /** The field that changed, such as "manager", or what happened, such as "invited". */
  kind: string;
  old_value?: string | null;
  new_value?: string | null;
  created_at?: Date;
}

export class TeamChange
  extends Model<TeamChangeAttributes, Optional<TeamChangeAttributes, "id">>
  implements TeamChangeAttributes
{
  public id!: string;
  public user_id!: string;
  public actor_id?: string | null;
  public actor_name?: string | null;
  public kind!: string;
  public old_value?: string | null;
  public new_value?: string | null;
  public readonly created_at!: Date;
}

TeamChange.init(
  {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    user_id: { type: DataTypes.UUID, allowNull: false, references: { model: User, key: "id" }, onDelete: "CASCADE" },
    actor_id: { type: DataTypes.UUID, allowNull: true, references: { model: User, key: "id" }, onDelete: "SET NULL" },
    actor_name: { type: DataTypes.STRING, allowNull: true },
    kind: { type: DataTypes.STRING(30), allowNull: false },
    old_value: { type: DataTypes.STRING, allowNull: true },
    new_value: { type: DataTypes.STRING, allowNull: true },
  },
  {
    sequelize,
    modelName: "TeamChange",
    tableName: "team_changes",
    updatedAt: false,
    indexes: [{ fields: ["user_id", "created_at"] }],
  },
);
