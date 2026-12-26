import { DataTypes, Model, Optional } from "sequelize";
import { sequelize } from "../config/database";
import { User } from "./User";

/** A company that uses the app. It pays for its own AI, with its own keys. */
export interface CompanyAttributes {
  id: string;
  name: string;
  /** Who signed it up, and looks after its AI. */
  owner_id?: string | null;
  /** The company that runs the app. Exactly one is. */
  is_host: boolean;
  /** Whether its AI may use the key of whoever runs the app, while it has none of its own. */
  may_use_our_key: boolean;
  /** What that may cost in a month, in dollars. Empty: as much as its own limits allow. */
  our_key_limit?: number | null;
  /** When a day and a month begin for it. */
  time_zone: string;
  created_at?: Date;
  updated_at?: Date;
}

export class Company
  extends Model<
    CompanyAttributes,
    Optional<CompanyAttributes, "id" | "is_host" | "may_use_our_key" | "our_key_limit" | "time_zone">
  >
  implements CompanyAttributes
{
  declare id: string;
  declare name: string;
  declare owner_id: string | null;
  declare is_host: boolean;
  declare may_use_our_key: boolean;
  declare our_key_limit: number | null;
  declare time_zone: string;
  declare readonly created_at: Date;
  declare readonly updated_at: Date;
}

Company.init(
  {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    name: { type: DataTypes.STRING(120), allowNull: false },
    owner_id: { type: DataTypes.UUID, allowNull: true, references: { model: User, key: "id" }, onDelete: "SET NULL" },
    is_host: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    may_use_our_key: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    our_key_limit: { type: DataTypes.DOUBLE, allowNull: true },
    time_zone: { type: DataTypes.STRING(60), allowNull: false, defaultValue: "UTC" },
  },
  { sequelize, modelName: "Company", tableName: "companies" },
);
