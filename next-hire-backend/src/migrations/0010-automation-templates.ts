import { DataTypes } from "sequelize";
import { AutomationTemplate } from "../models";
import { addColumnIfMissing, type Migration } from ".";

/** Templates, actions that wait for a yes, and candidates who stop automatic emails. Only adds. */
export const automationTemplates: Migration = {
  id: "0010-automation-templates",
  up: async () => {
    await AutomationTemplate.sync();
    await addColumnIfMissing("automation_steps", "approved_at", { type: DataTypes.DATE });
    await addColumnIfMissing("candidates", "stopped_emails_at", { type: DataTypes.DATE });
  },
};
