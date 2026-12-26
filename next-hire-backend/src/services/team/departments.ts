import { UniqueConstraintError, type Transaction } from "sequelize";
import { createError } from "../../middleware/errorHandler";
import { Department, Recruiter, TeamChange } from "../../models";
import { changeTeam, lineAbove, loadTeam, nameOf, statusOf } from "./members";
import { findIn } from "./rules";

export interface DepartmentEdit {
  name: string;
  parent_id?: string | null;
  head_id?: string | null;
}

const findDepartment = async (id: string, transaction?: Transaction): Promise<Department> => {
  const department = await Department.findByPk(id, { transaction });
  if (!department) throw createError("This department no longer exists", 404);
  return department;
};

/** Two things of one name: refused by the database, also when they are added at the same moment. */
export const saveNamed = async <Result>(name: string, save: () => Promise<Result>): Promise<Result> => {
  try {
    return await save();
  } catch (error) {
    if (error instanceof UniqueConstraintError) throw createError(`There is already one named ${name}`, 409);
    throw error;
  }
};

export const listDepartments = async () => {
  const [departments, team] = await Promise.all([Department.findAll({ order: [["name", "ASC"]] }), loadTeam()]);
  const present = team.filter((one) => statusOf(one) !== "deactivated");
  return departments.map(({ id, name, parent_id, head_id }) => {
    const head = present.find(({ user_id }) => user_id === head_id);
    return {
      id,
      name,
      parent_id: parent_id ?? null,
      head: head ? { id: head.user_id, name: nameOf(head) } : null,
      people: present.filter(({ department_id }) => department_id === id).length,
    };
  });
};

const assertFits = async (id: string | undefined, { parent_id, head_id }: DepartmentEdit, transaction: Transaction) => {
  if (head_id && statusOf(findIn(await loadTeam(transaction), head_id)) === "deactivated") {
    throw createError("Someone who is deactivated can't head a department", 409);
  }
  if (!parent_id) return;
  const departments = await Department.findAll({ transaction });
  const parent = departments.find((one) => one.id === parent_id);
  if (!parent) throw createError("The department above no longer exists. Choose another one", 409);
  const above = new Map(departments.map((one) => [one.id, one.parent_id] as const));
  if (id && (parent_id === id || lineAbove(parent_id, above).includes(id))) {
    throw createError(`${parent.name} is part of this department, so it can't be above it`, 409);
  }
};

export const createDepartment = (edit: DepartmentEdit): Promise<Department> =>
  changeTeam(async (transaction) => {
    await assertFits(undefined, edit, transaction);
    return saveNamed(edit.name, () => Department.create({ ...edit }, { transaction }));
  });

export const updateDepartment = (id: string, edit: DepartmentEdit) =>
  changeTeam(async (transaction) => {
    const department = await findDepartment(id, transaction);
    await assertFits(id, edit, transaction);
    await saveNamed(edit.name, () => department.update({ ...edit }, { transaction }));
  });

/** Its people move to another department. Departments inside it move up to the one above. */
export const deleteDepartment = (id: string, moveTo: string | undefined, by: { id: string; name: string }) =>
  changeTeam(async (transaction) => {
    const department = await findDepartment(id, transaction);
    const people = await Recruiter.findAll({ where: { department_id: id }, transaction });
    if (people.length > 0 && !moveTo) {
      throw createError(`${department.name} still has people in it. Choose where they go`, 409);
    }
    if (moveTo === id) throw createError("Choose another department for its people", 409);
    const target = moveTo ? await findDepartment(moveTo, transaction) : undefined;
    for (const person of people) await person.update({ department_id: target?.id ?? null }, { transaction });
    await TeamChange.bulkCreate(
      people.map(({ user_id }) => ({
        user_id,
        actor_id: by.id,
        actor_name: by.name,
        kind: "department",
        old_value: department.name,
        new_value: target?.name,
      })),
      { transaction },
    );
    await Department.update({ parent_id: department.parent_id ?? null }, { where: { parent_id: id }, transaction });
    await department.destroy({ transaction });
  });
