import { keepTrue } from "./fieldRules";
import { DataTypes, Model, Optional } from "sequelize";
import { sequelize } from "../config/database";
import { companyColumn } from "./ownership";
import { User } from "./User";
import { currencyColumn, decimalColumn, jsonArrayColumn, phoneColumn, wordsColumn } from "../utils/sequelizeFields";
import { nextRecordNumber } from "../utils/recordNumbers";
import type { CandidateSkill } from "./CandidateSkill";
import type { Experience } from "./Experience";
import type { Education } from "./Education";

export interface CandidateAttributes {
  id: string;
  candidate_id: string; // Human readable ID like CAND-2026-0001
  user_id: string;
  created_by?: string | null;
  /** The company that added them, and looks after the profile. Empty for whoever signed up themselves. */
  company_id?: string | null;
  first_name?: string;
  last_name?: string;
  phone?: string;
  location?: string;
  current_salary?: number;
  expected_salary?: number;
  /** Of both salaries. */
  salary_currency?: string;
  experience_years?: number;
  resume_url?: string | null;
  /** When the newest one came in. */
  resume_added_at?: Date | null;
  linkedin_url?: string;
  portfolio_url?: string;
  skills?: string[]; // Array of skill names
  availability_status: "available" | "not_available" | "interviewing";
  preferred_job_types?: string[]; // Array of job types
  preferred_locations?: string[]; // Array of locations
  bio?: string;
  rating?: number | null; // Recruiter-assigned rating, 0-5 in 0.5 increments
  embedding?: number[] | null; // Vector embedding for semantic matching
  stopped_emails_at?: Date | null; // Since when the candidate wants no automatic emails
  created_at?: Date;
  updated_at?: Date;
}

export type CandidateCreationAttributes = Optional<
  CandidateAttributes,
  "id" | "candidate_id" | "availability_status" | "created_at" | "updated_at" | "created_by"
>;

export class Candidate extends Model<CandidateAttributes, CandidateCreationAttributes> implements CandidateAttributes {
  public id!: string;
  public candidate_id!: string;
  public user_id!: string;
  public created_by?: string | null;
  public company_id?: string | null;
  public first_name?: string;
  public last_name?: string;
  public phone?: string;
  public location?: string;
  public current_salary?: number;
  public expected_salary?: number;
  public salary_currency?: string;
  public experience_years?: number;
  public resume_url?: string | null;
  public resume_added_at?: Date | null;
  public linkedin_url?: string;
  public portfolio_url?: string;
  public skills?: string[];
  public availability_status!: "available" | "not_available" | "interviewing";
  public preferred_job_types?: string[];
  public preferred_locations?: string[];
  public bio?: string;
  public rating?: number | null;
  public embedding?: number[] | null;
  public stopped_emails_at?: Date | null;

  // Timestamps
  public readonly created_at!: Date;
  public readonly updated_at!: Date;

  // Associations
  public user?: User;
  public candidateSkills?: CandidateSkill[];
  public experiences?: Experience[];
  public education?: Education[];

  // Hide the raw embedding vector from API responses - it's large and only
  // used internally for similarity search.
  public toJSON(): object {
    const values: Partial<CandidateAttributes> = { ...this.get() };
    delete values.embedding;
    return values;
  }
}

Candidate.init(
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    candidate_id: {
      type: DataTypes.STRING,
      allowNull: true,
      unique: true,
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
    company_id: companyColumn(),
    created_by: {
      type: DataTypes.UUID,
      allowNull: true,
      references: {
        model: User,
        key: "id",
      },
      onDelete: "SET NULL",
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
    location: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    current_salary: decimalColumn("current_salary", 10, 2),
    expected_salary: decimalColumn("expected_salary", 10, 2),
    salary_currency: currencyColumn("salary_currency"),
    experience_years: {
      type: DataTypes.INTEGER,
      allowNull: true,
      validate: {
        min: 0,
        max: 50,
      },
    },
    resume_url: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    resume_added_at: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    linkedin_url: {
      type: DataTypes.STRING,
      allowNull: true,
      validate: {
        isUrl: true,
      },
    },
    portfolio_url: {
      type: DataTypes.STRING,
      allowNull: true,
      validate: {
        isUrl: true,
      },
    },
    skills: wordsColumn("skills", { unsafeParse: true }),
    availability_status: {
      type: DataTypes.ENUM("available", "not_available", "interviewing"),
      allowNull: false,
      defaultValue: "available",
    },
    preferred_job_types: jsonArrayColumn("preferred_job_types", { unsafeParse: true }),
    preferred_locations: jsonArrayColumn("preferred_locations", { unsafeParse: true }),
    bio: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    rating: decimalColumn("rating", 2, 1, { validate: { min: 0, max: 5 } }),
    stopped_emails_at: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    embedding: {
      type: DataTypes.TEXT,
      allowNull: true,
      get() {
        const value = this.getDataValue("embedding") as unknown as string;
        if (!value) return null;
        try {
          return JSON.parse(value);
        } catch {
          return null;
        }
      },
      set(value: number[] | null) {
        this.setDataValue("embedding", (value ? JSON.stringify(value) : null) as never);
      },
    },
  },
  {
    sequelize,
    modelName: "Candidate",
    // The AI vector is about 15 KB of text per row. Matching reads it with
    // `unscoped()`; nothing else needs it.
    defaultScope: { attributes: { exclude: ["embedding"] } },
    tableName: "candidates",
    hooks: {
      beforeCreate: async (candidate: Candidate) => {
        if (!candidate.candidate_id) {
          candidate.candidate_id = await nextRecordNumber(
            Candidate,
            "candidate_id",
            `CAND-${new Date().getFullYear()}-`,
            4,
          );
        }
      },
    },
    indexes: [
      {
        unique: true,
        fields: ["candidate_id"],
      },
      {
        unique: true,
        fields: ["user_id"],
      },
      {
        fields: ["availability_status"],
      },
      {
        fields: ["location"],
      },
      {
        fields: ["experience_years"],
      },
      {
        fields: ["created_by"],
      },
      {
        fields: ["company_id"],
      },
    ],
  },
);

// Somebody who just signed up has no name yet, but nobody can take one away.
keepTrue(Candidate, (candidate) => {
  const { first_name } = candidate;
  const isLeftOut = candidate.isNewRecord && (first_name === undefined || first_name === null);
  return candidate.changed("first_name") && !isLeftOut && !first_name?.trim() ? "First name is required" : undefined;
});
