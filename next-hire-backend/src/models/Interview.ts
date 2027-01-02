import { keepWithTeam } from "./people";
import { DataTypes, Model, Optional } from "sequelize";
import { sequelize } from "../config/database";
import { User } from "./User";
import { Submission } from "./Submission";
import { jsonArrayColumn } from "../utils/sequelizeFields";
import { nextRecordNumber } from "../utils/recordNumbers";
import type { StoredNote, StoredAttachment } from "../types/records";

/** Something to ask, with what the candidate said. */
export interface InterviewQuestion {
  question: string;
  answer?: string | null;
  /** From 1 to 5. */
  rating?: number | null;
}

export interface InterviewAttributes {
  id: string;
  interview_id: string; // Human readable ID like INT-0001
  submission_id: string;
  /** The team member who holds it, or who looks after it when someone outside the team does. */
  interviewer_id: string;
  /** Someone outside the team who holds it, such as a manager of the client. */
  interviewer_email?: string | null;
  interviewer_name?: string | null;
  questions?: InterviewQuestion[];
  summary?: string | null;
  interview_type: "phone" | "video" | "in_person" | "technical" | "behavioral";
  scheduled_at: Date;
  duration_minutes: number;
  location?: string; // Physical location
  meeting_link?: string; // Video meeting link
  status: "scheduled" | "in_progress" | "completed" | "cancelled" | "no_show";
  notes?: string;
  rating?: number; // 1-5 rating
  feedback?: string;
  attachments?: StoredAttachment[];
  notes_history?: StoredNote[];
  created_by: string;
  created_at?: Date;
  updated_at?: Date;
}

export type InterviewCreationAttributes = Optional<
  InterviewAttributes,
  "id" | "interview_id" | "status" | "duration_minutes" | "created_at" | "updated_at"
>;

export class Interview extends Model<InterviewAttributes, InterviewCreationAttributes> implements InterviewAttributes {
  public id!: string;
  public interview_id!: string;
  public submission_id!: string;
  public interviewer_id!: string;
  public interviewer_email?: string | null;
  public interviewer_name?: string | null;
  public questions?: InterviewQuestion[];
  public summary?: string | null;
  public interview_type!: "phone" | "video" | "in_person" | "technical" | "behavioral";
  public scheduled_at!: Date;
  public duration_minutes!: number;
  public location?: string;
  public meeting_link?: string;
  public status!: "scheduled" | "in_progress" | "completed" | "cancelled" | "no_show";
  public notes?: string;
  public rating?: number;
  public feedback?: string;
  public attachments?: StoredAttachment[];
  public notes_history?: StoredNote[];
  public created_by!: string;

  // Timestamps
  public readonly created_at!: Date;
  public readonly updated_at!: Date;

  // Associations
  public submission?: Submission;
  public interviewer?: User;
  public creator?: User;
}

Interview.init(
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    interview_id: {
      type: DataTypes.STRING,
      allowNull: true,
      unique: true,
    },
    submission_id: {
      type: DataTypes.UUID,
      allowNull: false,
      references: {
        model: Submission,
        key: "id",
      },
      onDelete: "CASCADE",
    },
    interviewer_id: {
      type: DataTypes.UUID,
      allowNull: false,
      references: {
        model: User,
        key: "id",
      },
    },
    interviewer_email: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    interviewer_name: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    questions: jsonArrayColumn("questions"),
    summary: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    interview_type: {
      type: DataTypes.ENUM("phone", "video", "in_person", "technical", "behavioral"),
      allowNull: false,
    },
    scheduled_at: {
      type: DataTypes.DATE,
      allowNull: false,
    },
    duration_minutes: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 60,
      validate: {
        min: 15,
        max: 480, // 8 hours max
      },
    },
    location: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    meeting_link: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    status: {
      type: DataTypes.ENUM("scheduled", "in_progress", "completed", "cancelled", "no_show"),
      allowNull: false,
      defaultValue: "scheduled",
    },
    notes: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    rating: {
      type: DataTypes.INTEGER,
      allowNull: true,
      validate: {
        min: 1,
        max: 5,
      },
    },
    feedback: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    attachments: jsonArrayColumn("attachments"),
    notes_history: jsonArrayColumn("notes_history"),
    created_by: {
      type: DataTypes.UUID,
      allowNull: false,
      references: {
        model: User,
        key: "id",
      },
    },
  },
  {
    sequelize,
    modelName: "Interview",
    tableName: "interviews",
    hooks: {
      beforeCreate: async (interview: Interview) => {
        if (!interview.interview_id) {
          interview.interview_id = await nextRecordNumber(Interview, "interview_id", "INT-", 4);
        }
      },
    },
    indexes: [
      {
        unique: true,
        fields: ["interview_id"],
      },
      {
        fields: ["submission_id"],
      },
      {
        fields: ["interviewer_id"],
      },
      {
        fields: ["scheduled_at"],
      },
      {
        fields: ["status"],
      },
      {
        fields: ["created_by"],
      },
    ],
  },
);

keepWithTeam(Interview, "interviewer_id");
