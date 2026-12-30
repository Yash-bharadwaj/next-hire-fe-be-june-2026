import { DataTypes } from "sequelize";
import { addColumnIfMissing, type Migration } from ".";
import { sequelize } from "../config/database";

/**
 * An agent can start by itself: then an automation belongs to it. What it said
 * that way stands on the page of the record too, so a report can come from a
 * run. And a resume that comes in is an event, because the candidate says when.
 */
export const agentTriggers: Migration = {
  id: "0038-agent-triggers",
  up: async () => {
    await addColumnIfMissing("automations", "agent_id", {
      type: DataTypes.UUID,
      allowNull: true,
      references: { model: "automation_templates", key: "id" },
      onDelete: "CASCADE",
    });
    await sequelize.query("CREATE UNIQUE INDEX IF NOT EXISTS automations_agent_id ON automations (agent_id)");
    await addColumnIfMissing("record_reports", "run_id", {
      type: DataTypes.UUID,
      allowNull: true,
      references: { model: "automation_runs", key: "id" },
      onDelete: "SET NULL",
    });
    await addColumnIfMissing("candidates", "resume_added_at", { type: DataTypes.DATE, allowNull: true });
    await sequelize.query(
      `UPDATE candidates SET resume_added_at =
         (SELECT MAX(created_at) FROM candidate_resumes WHERE candidate_resumes.candidate_id = candidates.id)
       WHERE resume_added_at IS NULL`,
    );
  },
};
