import { DataTypes, QueryTypes } from "sequelize";
import { READY_ROLES } from "../access/permissionList";
import { Department, Recruiter, sequelize, TeamChange, TeamRole } from "../models";
import { addColumnIfMissing, type Migration } from ".";

/** Until now a department was a text that everyone typed themselves. */
const moveDepartments = async () => {
  const columns = await sequelize.getQueryInterface().describeTable("recruiters");
  if (!columns.department) return;
  const typed = await sequelize.query<{ id: string; department: string }>(
    "SELECT id, department FROM recruiters WHERE department IS NOT NULL AND department_id IS NULL",
    { type: QueryTypes.SELECT },
  );
  const known = new Map((await Department.findAll()).map((one) => [one.name.toLowerCase(), one.id]));
  for (const { id, department } of typed) {
    const name = department.trim().replace(/\s+/g, " ").slice(0, 80);
    if (!name) continue;
    const key = name.toLowerCase();
    if (!known.has(key)) known.set(key, (await Department.create({ name })).id);
    await Recruiter.update({ department_id: known.get(key) }, { where: { id }, silent: true });
  }
};

/** Roles, departments, and who reports to whom. */
export const team: Migration = {
  id: "0024-team",
  up: async () => {
    await TeamRole.sync();
    await Department.sync();
    await TeamChange.sync();
    const link = (model: string) => ({ type: DataTypes.UUID, allowNull: true, references: { model, key: "id" } });
    await addColumnIfMissing("recruiters", "role_id", link("team_roles"));
    await addColumnIfMissing("recruiters", "department_id", { ...link("departments"), onDelete: "SET NULL" });
    await addColumnIfMissing("recruiters", "manager_id", { ...link("users"), onDelete: "SET NULL" });
    await addColumnIfMissing("recruiters", "invite_hash", { type: DataTypes.STRING(64), allowNull: true });
    await addColumnIfMissing("recruiters", "invite_expires_at", { type: DataTypes.DATE, allowNull: true });
    await sequelize.query("CREATE INDEX IF NOT EXISTS recruiters_manager_id ON recruiters (manager_id)");
    // Two of the same name can't exist, also when two people add them at once.
    const inAnyCase = sequelize.getDialect() === "postgres" ? "LOWER(name)" : "name COLLATE NOCASE";
    for (const table of ["team_roles", "departments"]) {
      await sequelize.query(`CREATE UNIQUE INDEX IF NOT EXISTS ${table}_name ON ${table} (${inAnyCase})`);
    }

    if ((await TeamRole.count()) === 0) await TeamRole.bulkCreate(READY_ROLES);
    const usual = await TeamRole.findOne({ where: { is_default: true }, attributes: ["id"], rejectOnEmpty: true });
    await Recruiter.update({ role_id: usual.id }, { where: { role_id: null }, silent: true });
    await moveDepartments();
  },
};
