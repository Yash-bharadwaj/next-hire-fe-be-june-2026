import { keepWithTeam } from "./people";
import { DataTypes, Model, Optional } from "sequelize";
import { sequelize } from "../config/database";
import { User } from "./User";
import { Job } from "./Job";
import { Submission } from "./Submission";
import { BusinessPartner } from "./BusinessPartner";

export type TaskStatus = "not_started" | "in_progress" | "completed" | "not_applicable";

export interface TaskAttributes {
  id: string;
  title: string;
  description?: string;
  assigned_to: string;
  created_by: string;
  priority: "low" | "medium" | "high";
  status: TaskStatus;
  due_date?: Date;
  planned_completion_date?: Date;
  job_id?: string; // Optional link to job
  submission_id?: string; // Optional link to submission
  business_partner_id?: string; // Optional link to a business partner (client)
  interview_id?: string; // Made with this interview, and due when it takes place
  completed_at?: Date | null;
  created_at?: Date;
  updated_at?: Date;
}

export type TaskCreationAttributes = Optional<
  TaskAttributes,
  "id" | "priority" | "status" | "created_at" | "updated_at"
>;

export class Task extends Model<TaskAttributes, TaskCreationAttributes> implements TaskAttributes {
  public id!: string;
  public title!: string;
  public description?: string;
  public assigned_to!: string;
  public created_by!: string;
  public priority!: "low" | "medium" | "high";
  public status!: TaskStatus;
  public due_date?: Date;
  public planned_completion_date?: Date;
  public job_id?: string;
  public submission_id?: string;
  public business_partner_id?: string;
  public interview_id?: string;
  public completed_at?: Date | null;

  // Timestamps
  public readonly created_at!: Date;
  public readonly updated_at!: Date;

  // Associations
  public assignee?: User;
  public creator?: User;
  public job?: Job;
  public submission?: Submission;
  public businessPartner?: BusinessPartner;
}

Task.init(
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    title: {
      type: DataTypes.STRING,
      allowNull: false,
      validate: {
        len: [1, 200],
      },
    },
    description: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    assigned_to: {
      type: DataTypes.UUID,
      allowNull: false,
      references: {
        model: User,
        key: "id",
      },
    },
    created_by: {
      type: DataTypes.UUID,
      allowNull: false,
      references: {
        model: User,
        key: "id",
      },
    },
    priority: {
      type: DataTypes.ENUM("low", "medium", "high"),
      allowNull: false,
      defaultValue: "medium",
    },
    status: {
      // Legacy values ("pending", "cancelled") stay valid so historical rows
      // written before this status vocabulary changed don't break - they're
      // backfilled to the new values by ensureNewTaskStatuses() at startup.
      type: DataTypes.ENUM("not_started", "in_progress", "completed", "not_applicable", "pending", "cancelled"),
      allowNull: false,
      defaultValue: "not_started",
    },
    due_date: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    planned_completion_date: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    job_id: {
      type: DataTypes.UUID,
      allowNull: true,
      references: {
        model: Job,
        key: "id",
      },
      onDelete: "SET NULL",
    },
    submission_id: {
      type: DataTypes.UUID,
      allowNull: true,
      references: {
        model: Submission,
        key: "id",
      },
      onDelete: "SET NULL",
    },
    business_partner_id: {
      type: DataTypes.UUID,
      allowNull: true,
      references: {
        model: BusinessPartner,
        key: "id",
      },
      onDelete: "SET NULL",
    },
    interview_id: {
      type: DataTypes.UUID,
      allowNull: true,
      references: {
        model: "interviews",
        key: "id",
      },
      onDelete: "CASCADE",
    },
    completed_at: {
      type: DataTypes.DATE,
      allowNull: true,
    },
  },
  {
    sequelize,
    modelName: "Task",
    tableName: "tasks",
    hooks: {
      beforeUpdate: (task: Task) => {
        if (task.status === "completed" && !task.completed_at) {
          task.completed_at = new Date();
        }
        if (task.status !== "completed" && task.completed_at) {
          task.completed_at = null;
        }
      },
    },
    indexes: [
      {
        fields: ["assigned_to"],
      },
      {
        fields: ["created_by"],
      },
      {
        fields: ["status"],
      },
      {
        fields: ["priority"],
      },
      {
        fields: ["due_date"],
      },
      {
        fields: ["job_id"],
      },
      {
        fields: ["submission_id"],
      },
      {
        fields: ["business_partner_id"],
      },
    ],
  },
);

keepWithTeam(Task, "assigned_to");
