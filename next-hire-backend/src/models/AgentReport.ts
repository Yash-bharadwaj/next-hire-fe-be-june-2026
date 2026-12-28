import { DataTypes, Model, Optional } from "sequelize";
import type { AiUse } from "../ai/gateway";
import type { WebSources } from "../automations/agents";
import type { FilledPlace, ProblemCode } from "../automations/types";
import { sequelize } from "../config/database";
import { AutomationTemplate } from "./Automation";
import { BusinessPartner } from "./BusinessPartner";

/**
 * What an agent said about a client on the client's own page, each time that it
 * was asked. Like the runs of events, it is kept for 30 days. See
 * automations/agentReports.ts.
 */
export interface AgentReportAttributes {
  id: string;
  agent_id: string;
  business_partner_id: string;
  status: "done" | "failed";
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
  declare business_partner_id: string;
  declare status: AgentReportAttributes["status"];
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
    business_partner_id: {
      type: DataTypes.UUID,
      allowNull: false,
      references: { model: BusinessPartner, key: "id" },
      onDelete: "CASCADE",
    },
    status: { type: DataTypes.STRING(10), allowNull: false },
    answers: { type: DataTypes.JSON, allowNull: false, defaultValue: [] },
    web: { type: DataTypes.JSON, allowNull: true },
    problem: { type: DataTypes.STRING(30), allowNull: true },
    ai: { type: DataTypes.JSON, allowNull: false, defaultValue: [] },
    ms: { type: DataTypes.INTEGER, allowNull: false },
  },
  {
    sequelize,
    modelName: "AgentReport",
    tableName: "agent_reports",
    updatedAt: false,
    indexes: [{ fields: ["business_partner_id", "agent_id", "created_at"] }, { fields: ["agent_id"] }],
  },
);
