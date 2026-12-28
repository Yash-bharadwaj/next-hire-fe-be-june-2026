import { DataTypes, Model, Optional } from "sequelize";
import { sequelize } from "../config/database";
import { companyColumn } from "./ownership";

/** Whose work someone sees and may change: their own, that of everyone below them as well, or all. */
export type Reach = "own" | "team" | "all";

/** What a group of people in the team may do. The permissions themselves are listed in access/permissionList.ts. */
export interface TeamRoleAttributes {
  id: string;
  /** Each company has its own. */
  company_id?: string | null;
  name: string;
  description?: string | null;
  permissions: string[];
  reach: Reach;
  /** Given to whoever joins without a role. Exactly one role has it. */
  is_default: boolean;
  /** The Administrator: holds every permission, also later ones, and can't be changed or deleted. */
  is_administrator: boolean;
  created_at?: Date;
  updated_at?: Date;
}

export class TeamRole
  extends Model<
    TeamRoleAttributes,
    Optional<TeamRoleAttributes, "id" | "permissions" | "reach" | "is_default" | "is_administrator">
  >
  implements TeamRoleAttributes
{
  public id!: string;
  public company_id?: string | null;
  public name!: string;
  public description?: string | null;
  public permissions!: string[];
  public reach!: Reach;
  public is_default!: boolean;
  public is_administrator!: boolean;
  public readonly created_at!: Date;
  public readonly updated_at!: Date;
}

TeamRole.init(
  {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    company_id: companyColumn(),
    name: { type: DataTypes.STRING(60), allowNull: false },
    description: { type: DataTypes.STRING(200), allowNull: true },
    permissions: { type: DataTypes.JSON, allowNull: false, defaultValue: [] },
    reach: { type: DataTypes.STRING(10), allowNull: false, defaultValue: "own" },
    is_default: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    is_administrator: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  },
  { sequelize, modelName: "TeamRole", tableName: "team_roles" },
);
