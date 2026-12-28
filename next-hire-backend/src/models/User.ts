import { DataTypes, Model, Optional } from "sequelize";
import type { Candidate } from "./Candidate";
import type { Recruiter } from "./Recruiter";
import type { Vendor } from "./Vendor";
import { sequelize } from "../config/database";

export interface UserAttributes {
  id: string;
  /** Empty for a candidate whose address nobody knows yet. Everyone who signs in has one. */
  email: string | null;
  password: string;
  role: "candidate" | "recruiter" | "vendor" | "admin";
  status: "active" | "inactive" | "suspended";
  email_verified: boolean;
  email_verified_at?: Date;
  otp?: string | null;
  otp_expires_at?: Date | null;
  reset_token?: string | null;
  reset_token_expires_at?: Date | null;
  last_login_at?: Date;
  profile_image_url?: string;
  /** Goes up with every password change, which ends the sign-ins from before it. */
  session_version: number;
  created_at?: Date;
  updated_at?: Date;
}

export type UserCreationAttributes = Optional<
  UserAttributes,
  "id" | "status" | "email_verified" | "session_version" | "created_at" | "updated_at"
>;

export class User extends Model<UserAttributes, UserCreationAttributes> implements UserAttributes {
  public id!: string;
  public email!: string | null;
  public password!: string;
  public role!: "candidate" | "recruiter" | "vendor" | "admin";
  public status!: "active" | "inactive" | "suspended";
  public email_verified!: boolean;
  public email_verified_at?: Date;
  public otp?: string | null;
  public otp_expires_at?: Date | null;
  public reset_token?: string | null;
  public reset_token_expires_at?: Date | null;
  public last_login_at?: Date;
  public profile_image_url?: string;
  public session_version!: number;

  // Timestamps
  public readonly created_at!: Date;
  public readonly updated_at!: Date;

  // Associations
  public candidateProfile?: Candidate | null;
  public recruiterProfile?: Recruiter | null;
  public vendorProfile?: Vendor | null;
}

User.init(
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    email: {
      type: DataTypes.STRING,
      allowNull: true,
      unique: true,
      validate: {
        isEmail: true,
      },
    },
    password: {
      type: DataTypes.STRING,
      allowNull: false,
      validate: {
        len: [8, 255],
      },
    },
    role: {
      type: DataTypes.ENUM("candidate", "recruiter", "vendor", "admin"),
      allowNull: false,
    },
    status: {
      type: DataTypes.ENUM("active", "inactive", "suspended"),
      allowNull: false,
      defaultValue: "inactive",
    },
    email_verified: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    },
    email_verified_at: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    otp: {
      type: DataTypes.STRING(6),
      allowNull: true,
    },
    otp_expires_at: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    reset_token: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    reset_token_expires_at: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    last_login_at: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    profile_image_url: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    session_version: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
    },
  },
  {
    sequelize,
    modelName: "User",
    tableName: "users",
    indexes: [
      {
        unique: true,
        fields: ["email"],
      },
      {
        fields: ["role"],
      },
      {
        fields: ["status"],
      },
    ],
  },
);
