import { ValidationError } from "sequelize";
import type { Viewer } from "../../access/viewer";
import { createError, type AppError } from "../../middleware/errorHandler";
import { Department, TeamRole } from "../../models";
import { runInBackground } from "../../utils/background";
import { isPhoneNumber } from "../../validators/phoneValidator";
import { applyEdit } from "./changes";
import { addPerson, sendInvitation } from "./invitations";
import { changeTeam, loadTeam, type TeamRecord } from "./members";
import { actorIn } from "./rules";

/** One line of a file with people. Roles and departments by name, managers by email address. */
export interface ImportRow {
  first_name: string;
  last_name?: string;
  email: string;
  job_title?: string;
  phone?: string;
  role?: string;
  department?: string;
  manager_email?: string;
}

export interface ImportReport {
  /** By line, counted from 0. With any of these nobody is added. */
  problems: { row: number; message: string }[];
  added: number;
  new_departments: string[];
}

/** Undoes everything that was tried. */
class NothingAdded extends Error {
  constructor(readonly report: ImportReport) {
    super("Nothing was added");
  }
}

const LONGEST = { first_name: 60, last_name: 60, job_title: 100, department: 80 } as const;

const NO_ADDRESS = "The email address is missing or isn't valid";

const problemWith = (row: ImportRow): string | undefined => {
  if (!row.first_name) return "The first name is missing";
  if (!row.email) return NO_ADDRESS;
  if (row.phone && !isPhoneNumber(row.phone)) return `${row.phone} isn't a phone number`;
  const tooLong = (Object.keys(LONGEST) as (keyof typeof LONGEST)[]).find(
    (field) => (row[field]?.length ?? 0) > LONGEST[field],
  );
  return tooLong && `The ${tooLong.replace("_", " ")} can have up to ${LONGEST[tooLong]} characters`;
};

/** Files hold spaces, empty cells and numbers. */
const tidy = (row: ImportRow): ImportRow =>
  Object.fromEntries(
    Object.entries(row).flatMap(([field, value]) => {
      const text = value === null || value === undefined || typeof value === "object" ? "" : String(value).trim();
      return text ? [[field, text]] : [];
    }),
  ) as unknown as ImportRow;

const same = (one: string, other: string) => one.trim().toLowerCase() === other.trim().toLowerCase();

/**
 * Adds everyone in a file, or nobody. Managers may come further down in the
 * file than their people, so reporting lines are drawn once everybody is there.
 * A trial run does all of it as well and then undoes it, so that what it finds
 * is exactly what would go wrong.
 */
export const importPeople = async (viewer: Viewer, given: ImportRow[], isTrial: boolean): Promise<ImportReport> => {
  const rows = given.map(tidy);
  const invited: { person: TeamRecord; key: string }[] = [];
  let inviter: TeamRecord | undefined;
  try {
    return await changeTeam(async (transaction) => {
      const team = await loadTeam(transaction);
      const actor = actorIn(team, viewer);
      inviter = actor.self;
      const roles = await TeamRole.findAll({ transaction });
      const departments = await Department.findAll({ transaction });
      const report: ImportReport = { problems: [], added: 0, new_departments: [] };
      const added = new Map<number, TeamRecord>();
      const addresses = new Set<string>();

      /** A refusal belongs to the line. Anything else is our own failure and stops the import. */
      const onLine = async (row: number, work: () => Promise<void>) => {
        try {
          await work();
        } catch (error) {
          // The account itself refuses what isn't an address.
          if (error instanceof ValidationError) return void report.problems.push({ row, message: NO_ADDRESS });
          const { statusCode, message } = error as AppError;
          if (!statusCode || statusCode >= 500) throw error;
          report.problems.push({ row, message });
        }
      };

      for (const [index, row] of rows.entries()) {
        await onLine(index, async () => {
          const problem = problemWith(row);
          if (problem) throw createError(problem, 400);
          const address = row.email.toLowerCase();
          if (addresses.has(address)) throw createError(`${row.email} is in the file more than once`, 409);
          addresses.add(address);
          const role = row.role ? roles.find(({ name }) => same(name, row.role!)) : roles.find((one) => one.is_default);
          if (!role) throw createError(`There is no role named ${row.role}`, 400);
          let department = row.department ? departments.find(({ name }) => same(name, row.department!)) : undefined;
          if (row.department && !department) {
            department = await Department.create({ name: row.department.trim() }, { transaction });
            departments.push(department);
            report.new_departments.push(department.name);
          }
          const { first_name, last_name, email, job_title, phone } = row;
          const details = { first_name, last_name, email, job_title, phone };
          const one = await addPerson(
            team,
            actor,
            { ...details, role_id: role.id, department_id: department?.id },
            transaction,
          );
          added.set(index, one.person);
          invited.push(one);
        });
      }
      for (const [index, person] of added) {
        const { manager_email } = rows[index];
        if (!manager_email) continue;
        await onLine(index, async () => {
          const manager = team.find(({ user }) => same(user.email, manager_email));
          if (!manager) throw createError(`The manager ${manager_email} isn't in the team or in the file`, 400);
          await applyEdit(team, actor, person, { manager_id: manager.user_id }, transaction);
        });
      }

      report.added = added.size;
      report.problems.sort((a, b) => a.row - b.row);
      if (isTrial || report.problems.length > 0) throw new NothingAdded(report);
      runInBackground("team invitations", async () => {
        for (const { person, key } of invited) await sendInvitation(person, key, inviter!);
      });
      return report;
    });
  } catch (error) {
    if (error instanceof NothingAdded) return error.report;
    throw error;
  }
};
