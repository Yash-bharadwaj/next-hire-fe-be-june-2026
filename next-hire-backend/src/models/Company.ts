import { DataTypes, Model, Optional } from "sequelize";
import { sequelize } from "../config/database";
import { User } from "./User";
import type { PlacementType } from "./placementParts";

/** How many people work there. */
export const COMPANY_SIZES = ["1-10", "11-50", "51-200", "201-500", "501+"] as const;

/** What a company says about itself. */
export interface CompanyDetails {
  industry?: string | null;
  size?: (typeof COMPANY_SIZES)[number] | null;
  website?: string | null;
  phone?: string | null;
  country?: string | null;
  state?: string | null;
  city?: string | null;
  address?: string | null;
  postal_code?: string | null;
  tax_id?: string | null;
}

export const COMPANY_DETAILS = [
  "industry",
  "size",
  "website",
  "phone",
  "country",
  "state",
  "city",
  "address",
  "postal_code",
  "tax_id",
] as const satisfies readonly (keyof CompanyDetails)[];

/** A company that uses the app. It pays for its own AI, with its own keys. */
export interface CompanyAttributes extends CompanyDetails {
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
  /** Its kinds of employment. Null: the usual ones, see services/placementTypes.ts. */
  placement_types?: PlacementType[] | null;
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
  declare placement_types: PlacementType[] | null;
  declare industry: string | null;
  declare size: CompanyDetails["size"];
  declare website: string | null;
  declare phone: string | null;
  declare country: string | null;
  declare state: string | null;
  declare city: string | null;
  declare address: string | null;
  declare postal_code: string | null;
  declare tax_id: string | null;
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
    placement_types: {
      type: DataTypes.TEXT,
      allowNull: true,
      get(this: Company) {
        const stored = this.getDataValue("placement_types") as unknown as string | null;
        return stored ? (JSON.parse(stored) as PlacementType[]) : null;
      },
      set(this: Company, types: PlacementType[] | null) {
        this.setDataValue("placement_types", (types && JSON.stringify(types)) as unknown as PlacementType[] | null);
      },
    },
    industry: { type: DataTypes.STRING(60), allowNull: true },
    size: { type: DataTypes.STRING(20), allowNull: true },
    website: { type: DataTypes.STRING(255), allowNull: true },
    phone: { type: DataTypes.STRING(40), allowNull: true },
    country: { type: DataTypes.STRING(100), allowNull: true },
    state: { type: DataTypes.STRING(100), allowNull: true },
    city: { type: DataTypes.STRING(100), allowNull: true },
    address: { type: DataTypes.STRING(255), allowNull: true },
    postal_code: { type: DataTypes.STRING(20), allowNull: true },
    tax_id: { type: DataTypes.STRING(40), allowNull: true },
  },
  { sequelize, modelName: "Company", tableName: "companies" },
);
