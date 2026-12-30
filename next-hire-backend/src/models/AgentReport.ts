import { DataTypes, Model, Optional } from "sequelize";
import type { AiUse } from "../ai/gateway";
import type { WebSources } from "../automations/agents";
import type { ModuleKey } from "../automations/catalogue";
import type { FilledPlace, ProblemCode } from "../automations/types";
import { sequelize } from "../config/database";
import { AutomationRun, AutomationTemplate } from "./Automation";

/**
 * What an agent said about a record, to show on its page: each time that it was
 * asked there, and each time that an event started it. Like the runs of events,
 * it is kept for 30 days. See automations/agentReports.ts.
 */
export interface AgentReportAttributes {
  id: string;
  agent_id: string;
  module: ModuleKey;
  record_id: string;
  status: "done" | "failed";
  /** The run of the event that started it. Empty when a person did. */
  run_id?: string | null;
  answers: FilledPlace[];
  /** The pages that it is based on. */
  web?: WebSources | null;
  problem?: ProblemCode | null;
  /** What the AI used for it. */
  ai: AiUse[];
  /** How long it took, in milliseconds. */
  ms: number;
  created_at?: Date;
}

export class AgentReport extends Model<
  AgentReportAttributes,
  Optional<AgentReportAttributes, "id" | "answers" | "ai">
> {
  declare id: string;
  declare agent_id: string;
  declare module: ModuleKey;
  declare record_id: string;
  declare status: AgentReportAttributes["status"];
  declare run_id: string | null;
  declare answers: FilledPlace[];
  declare web: WebSources | null;
  declare problem: ProblemCode | null;
  declare ai: AiUse[];
  declare ms: number;
  declare readonly created_at: Date;
}

AgentReport.init(
  {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    agent_id: {
      type: DataTypes.UUID,
      allowNull: false,
      references: { model: AutomationTemplate, key: "id" },
      onDelete: "CASCADE",
    },
    module: { type: DataTypes.STRING(20), allowNull: false },
    // A record of any kind, so the database can't look after it. Like the runs of events, this goes after 30 days.
    record_id: { type: DataTypes.UUID, allowNull: false },
    status: { type: DataTypes.STRING(10), allowNull: false },
    run_id: {
      type: DataTypes.UUID,
      allowNull: true,
      references: { model: AutomationRun, key: "id" },
      onDelete: "SET NULL",
    },
    answers: { type: DataTypes.JSON, allowNull: false, defaultValue: [] },
    web: { type: DataTypes.JSON, allowNull: true },
    problem: { type: DataTypes.STRING(30), allowNull: true },
    ai: { type: DataTypes.JSON, allowNull: false, defaultValue: [] },
    ms: { type: DataTypes.INTEGER, allowNull: false },
  },
  {
    sequelize,
    modelName: "AgentReport",
    tableName: "record_reports",
    updatedAt: false,
    indexes: [{ fields: ["record_id", "agent_id", "created_at"] }, { fields: ["agent_id"] }],
  },
);
