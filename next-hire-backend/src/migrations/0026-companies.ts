import { DataTypes } from "sequelize";
import {
  AiChange,
  AiChoice,
  AiKey,
  AiModel,
  AiSettings,
  AiUsage,
  Company,
  Recruiter,
  sequelize,
  TeamRole,
} from "../models";
import { addColumnIfMissing, type Migration } from ".";

/** Companies, each with its own AI keys, models and limits. Everyone who is here already works for the one that runs the app. */
export const companies: Migration = {
  id: "0026-companies",
  up: async () => {
    await Company.sync();
    await addColumnIfMissing("recruiters", "company_id", {
      type: DataTypes.UUID,
      allowNull: true,
      references: { model: "companies", key: "id" },
      onDelete: "SET NULL",
    });
    await sequelize.query("CREATE INDEX IF NOT EXISTS recruiters_company_id ON recruiters (company_id)");
    // There is one that runs the app, also when two servers start at once.
    await sequelize.query("CREATE UNIQUE INDEX IF NOT EXISTS companies_host ON companies (is_host) WHERE is_host");

    const [host] = await Company.findOrCreate({
      where: { is_host: true },
      defaults: { name: "The Next Hire", is_host: true, may_use_our_key: true },
    });
    await Recruiter.update({ company_id: host.id }, { where: { company_id: null }, silent: true });
    if (!host.owner_id) {
      const first = await Recruiter.findOne({
        include: [{ model: TeamRole, as: "teamRole", where: { is_administrator: true }, required: true }],
        order: [["created_at", "ASC"]],
      });
      if (first) await host.update({ owner_id: first.user_id });
    }

    for (const model of [AiKey, AiModel, AiChoice, AiSettings, AiUsage, AiChange]) await model.sync();
  },
};
