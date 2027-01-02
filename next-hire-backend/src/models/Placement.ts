import { keepInOrder } from "./fieldRules";
import { DataTypes, Model, Optional } from "sequelize";
import { sequelize } from "../config/database";
import { User } from "./User";
import { Job } from "./Job";
import { Candidate } from "./Candidate";
import { Submission } from "./Submission";
import { currencyColumn, decimalColumn, jsonArrayColumn } from "../utils/sequelizeFields";
import { nextRecordNumber } from "../utils/recordNumbers";
import type { CompensationItem, OnboardingDocument, PayPeriod } from "./placementParts";
import type { StoredNote, StoredAttachment } from "../types/records";

export interface PlacementAttributes {
  id: string;
  placement_id: string; // Human readable placement ID like PL-2024-001
  job_id: string;
  candidate_id: string;
  submission_id: string;
  recruiter_id: string; // User ID of recruiter who made the placement
  vendor_id?: string; // User ID of vendor if placement was through vendor

  // Placement details
  start_date: Date;
  end_date?: Date; // For contract positions
  placement_type: "permanent" | "contract" | "temporary" | "temp_to_perm";

  // Financial details
  salary: number;
  salary_currency: string;
  billing_rate?: number; // For contract positions
  commission_amount?: number;
  commission_percentage?: number;

  /** The kind of employment, such as "Contract - India", and a copy of what belongs to it. */
  employment_type?: string | null;
  /** What the salary is for. */
  pay_period?: PayPeriod | null;
  compensation?: CompensationItem[];
  onboarding_documents?: OnboardingDocument[];

  // Status and tracking
  status: "active" | "completed" | "terminated" | "on_hold";
  termination_reason?: string | null;
  termination_date?: Date | null;

  // Additional details
  location: string;
  work_arrangement: "onsite" | "remote" | "hybrid";
  reporting_manager?: string;
  department?: string;
  notes?: string;

  // Onboarding tracking
  onboarding_status: "pending" | "in_progress" | "completed";
  onboarding_completed_at?: Date | null;

  // Performance tracking
  performance_rating?: number; // 1-5 scale
  performance_notes?: string;

  // Renewal tracking (for contracts)
  renewal_date?: Date;
  renewal_status?: "pending" | "renewed" | "not_renewed";

  // Notes & documents
  notes_history?: StoredNote[];
  attachments?: StoredAttachment[];

  created_by: string;
  created_at?: Date;
  updated_at?: Date;
}

export type PlacementCreationAttributes = Optional<
  PlacementAttributes,
  "id" | "placement_id" | "created_at" | "updated_at"
>;

export class Placement extends Model<PlacementAttributes, PlacementCreationAttributes> implements PlacementAttributes {
  public id!: string;
  public placement_id!: string;
  public job_id!: string;
  public candidate_id!: string;
  public submission_id!: string;
  public recruiter_id!: string;
  public vendor_id?: string;

  public start_date!: Date;
  public end_date?: Date;
  public placement_type!: "permanent" | "contract" | "temporary" | "temp_to_perm";

  public salary!: number;
  public salary_currency!: string;
  public billing_rate?: number;
  public commission_amount?: number;
  public commission_percentage?: number;
  public employment_type?: string | null;
  public pay_period?: PayPeriod | null;
  public compensation?: CompensationItem[];
  public onboarding_documents?: OnboardingDocument[];

  public status!: "active" | "completed" | "terminated" | "on_hold";
  public termination_reason?: string | null;
  public termination_date?: Date | null;

  public location!: string;
  public work_arrangement!: "onsite" | "remote" | "hybrid";
  public reporting_manager?: string;
  public department?: string;
  public notes?: string;

  public onboarding_status!: "pending" | "in_progress" | "completed";
  public onboarding_completed_at?: Date | null;

  public performance_rating?: number;
  public performance_notes?: string;

  public renewal_date?: Date;
  public renewal_status?: "pending" | "renewed" | "not_renewed";

  public notes_history?: StoredNote[];
  public attachments?: StoredAttachment[];

  public created_by!: string;
  public readonly created_at!: Date;
  public readonly updated_at!: Date;

  // Associations
  public job?: Job;
  public candidate?: Candidate;
  public submission?: Submission;
  public recruiter?: User;
  public vendor?: User;
  public creator?: User;
}

Placement.init(
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    placement_id: {
      type: DataTypes.STRING,
      allowNull: false,
      unique: true,
    },
    job_id: {
      type: DataTypes.UUID,
      allowNull: false,
      references: {
        model: "jobs",
        key: "id",
      },
    },
    candidate_id: {
      type: DataTypes.UUID,
      allowNull: false,
      references: {
        model: "candidates",
        key: "id",
      },
    },
    submission_id: {
      type: DataTypes.UUID,
      allowNull: false,
      references: {
        model: "submissions",
        key: "id",
      },
    },
    recruiter_id: {
      type: DataTypes.UUID,
      allowNull: false,
      references: {
        model: "users",
        key: "id",
      },
    },
    vendor_id: {
      type: DataTypes.UUID,
      allowNull: true,
      references: {
        model: "users",
        key: "id",
      },
    },
    start_date: {
      type: DataTypes.DATE,
      allowNull: false,
    },
    end_date: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    placement_type: {
      type: DataTypes.ENUM("permanent", "contract", "temporary", "temp_to_perm"),
      allowNull: false,
      defaultValue: "permanent",
    },
    salary: decimalColumn("salary", 12, 2, { allowNull: false }),
    salary_currency: currencyColumn("salary_currency"),
    billing_rate: decimalColumn("billing_rate", 10, 2),
    commission_amount: decimalColumn("commission_amount", 10, 2),
    commission_percentage: decimalColumn("commission_percentage", 5, 2, { validate: { min: 0, max: 100 } }),
    employment_type: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    pay_period: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    compensation: jsonArrayColumn("compensation"),
    onboarding_documents: jsonArrayColumn("onboarding_documents"),
    status: {
      type: DataTypes.ENUM("active", "completed", "terminated", "on_hold"),
      allowNull: false,
      defaultValue: "active",
    },
    termination_reason: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    termination_date: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    location: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    work_arrangement: {
      type: DataTypes.ENUM("onsite", "remote", "hybrid"),
      allowNull: false,
      defaultValue: "onsite",
    },
    reporting_manager: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    department: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    notes: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    onboarding_status: {
      type: DataTypes.ENUM("pending", "in_progress", "completed"),
      allowNull: false,
      defaultValue: "pending",
    },
    onboarding_completed_at: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    performance_rating: {
      type: DataTypes.INTEGER,
      allowNull: true,
      validate: {
        min: 1,
        max: 5,
      },
    },
    performance_notes: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    renewal_date: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    renewal_status: {
      type: DataTypes.ENUM("pending", "renewed", "not_renewed"),
      allowNull: true,
    },
    notes_history: jsonArrayColumn("notes_history"),
    attachments: jsonArrayColumn("attachments"),
    created_by: {
      type: DataTypes.UUID,
      allowNull: false,
      references: {
        model: "users",
        key: "id",
      },
    },
  },
  {
    sequelize,
    modelName: "Placement",
    tableName: "placements",
    hooks: {
      // The number is NOT NULL and validation runs before beforeCreate, so it
      // has to be filled in here.
      beforeValidate: async (placement: Placement) => {
        if (placement.isNewRecord && !placement.placement_id) {
          placement.placement_id = await nextRecordNumber(
            Placement,
            "placement_id",
            `PL-${new Date().getFullYear()}-`,
            3,
          );
        }
      },
    },
    indexes: [
      {
        unique: true,
        fields: ["placement_id"],
      },
      {
        fields: ["job_id"],
      },
      {
        fields: ["candidate_id"],
      },
      {
        fields: ["submission_id"],
      },
      {
        fields: ["recruiter_id"],
      },
      {
        fields: ["status"],
      },
      {
        fields: ["placement_type"],
      },
      {
        fields: ["start_date"],
      },
    ],
  },
);

keepInOrder(Placement, [["start_date", "end_date", "The end date is before the start date"]]);

/** The percentage decides the amount, so that the two never tell different things. */
Placement.addHook("beforeSave", (placement: Placement) => {
  const { salary, commission_percentage: percentage } = placement;
  const isTouched = (["salary", "commission_percentage", "commission_amount"] as const).some((name) =>
    placement.changed(name),
  );
  if (isTouched && percentage !== null && percentage !== undefined) {
    placement.commission_amount = Math.round(Number(salary) * Number(percentage)) / 100;
  }
});
