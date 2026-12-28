import { DataTypes, Model, Optional } from "sequelize";
import { sequelize } from "../config/database";
import { companyColumn } from "./ownership";
import { User } from "./User";

/** A part of the company. It says where someone works, never who they report to. */
export interface DepartmentAttributes {
  id: string;
  /** Each company has its own. */
  company_id?: string | null;
  name: string;
  /** The department it is a part of. */
  parent_id?: string | null;
  head_id?: string | null;
  created_at?: Date;
  updated_at?: Date;
}

export class Department
  extends Model<DepartmentAttributes, Optional<DepartmentAttributes, "id">>
  implements DepartmentAttributes
{
  public id!: string;
  public company_id?: string | null;
  public name!: string;
  public parent_id?: string | null;
  public head_id?: string | null;
  public readonly created_at!: Date;
  public readonly updated_at!: Date;
}

Department.init(
  {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    company_id: companyColumn(),
    name: { type: DataTypes.STRING(80), allowNull: false },
    parent_id: {
      type: DataTypes.UUID,
      allowNull: true,
      references: { model: "departments", key: "id" },
      onDelete: "SET NULL",
    },
    head_id: { type: DataTypes.UUID, allowNull: true, references: { model: User, key: "id" }, onDelete: "SET NULL" },
  },
  { sequelize, modelName: "Department", tableName: "departments" },
);
