import { DataTypes, Model, Optional } from "sequelize";
import { sequelize } from "../config/database";
import { phoneColumn } from "../utils/sequelizeFields";
import { Company, type CompanyDetails } from "./Company";
import { Department } from "./Department";
import { TeamRole } from "./TeamRole";
import { User } from "./User";

export interface RecruiterGoals {
  placements?: number;
  revenue?: number;
  submissions?: number;
}

export interface RecruiterAttributes {
  id: string;
  user_id: string;
  first_name?: string;
  last_name?: string | null;
  phone?: string;
  company_name?: string;
  /** Of the company they are signing up, until it is made. */
  company_details?: CompanyDetails | null;
  company_website?: string;
  job_title?: string;
  bio?: string;
  monthly_goals?: RecruiterGoals | null;
  role_id?: string | null;
  /** Whose AI they use. Empty until they first come in: see services/companies.ts. */
  company_id?: string | null;
  department_id?: string | null;
  /** The account of the person they report to. Nobody: they are at the top. */
  manager_id?: string | null;
  /** The secret end of the link in their invitation, hashed. Empty once they have accepted it. */
  invite_hash?: string | null;
  invite_expires_at?: Date | null;
  created_at?: Date;
  updated_at?: Date;
}

export type RecruiterCreationAttributes = Optional<RecruiterAttributes, "id" | "created_at" | "updated_at">;

export class Recruiter extends Model<RecruiterAttributes, RecruiterCreationAttributes> implements RecruiterAttributes {
  public id!: string;
  public user_id!: string;
  public first_name?: string;
  public last_name?: string | null;
  public phone?: string;
  public company_name?: string;
  public company_details?: CompanyDetails | null;
  public company_website?: string;
  public job_title?: string;
  public bio?: string;
  public monthly_goals?: RecruiterGoals | null;
  public role_id?: string | null;
  public company_id?: string | null;
  public department_id?: string | null;
  public manager_id?: string | null;
  public invite_hash?: string | null;
  public invite_expires_at?: Date | null;

  // Timestamps
  public readonly created_at!: Date;
  public readonly updated_at!: Date;

  // Associations
  public user?: User;
  public teamRole?: TeamRole | null;
  public company?: Company | null;
  public department?: Department | null;
}

Recruiter.init(
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    user_id: {
      type: DataTypes.UUID,
      allowNull: false,
      references: {
        model: User,
        key: "id",
      },
      onDelete: "CASCADE",
    },
    first_name: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    last_name: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    phone: phoneColumn(),
    company_name: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    company_details: { type: DataTypes.JSON, allowNull: true },
    company_website: {
      type: DataTypes.STRING,
      allowNull: true,
      validate: {
        isUrl: true,
      },
    },
    job_title: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    bio: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    monthly_goals: {
      type: DataTypes.TEXT,
      allowNull: true,
      get() {
        const value = this.getDataValue("monthly_goals") as unknown as string;
        if (!value) return null;
        try {
          return JSON.parse(value);
        } catch {
          return null;
        }
      },
      set(value: RecruiterGoals | null) {
        this.setDataValue("monthly_goals", (value ? JSON.stringify(value) : null) as never);
      },
    },
    role_id: { type: DataTypes.UUID, allowNull: true, references: { model: TeamRole, key: "id" } },
    company_id: {
      type: DataTypes.UUID,
      allowNull: true,
      references: { model: Company, key: "id" },
      onDelete: "SET NULL",
    },
    department_id: {
      type: DataTypes.UUID,
      allowNull: true,
      references: { model: Department, key: "id" },
      onDelete: "SET NULL",
    },
    manager_id: { type: DataTypes.UUID, allowNull: true, references: { model: User, key: "id" }, onDelete: "SET NULL" },
    invite_hash: { type: DataTypes.STRING(64), allowNull: true },
    invite_expires_at: { type: DataTypes.DATE, allowNull: true },
  },
  {
    sequelize,
    modelName: "Recruiter",
    tableName: "recruiters",
    indexes: [
      {
        unique: true,
        fields: ["user_id"],
      },
      {
        fields: ["company_name"],
      },
      { fields: ["manager_id"] },
    ],
  },
);
