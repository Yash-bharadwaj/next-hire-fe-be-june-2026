import { Op, type Transaction, type WhereOptions } from "sequelize";
import { knownTo, type Viewer } from "../../access/viewer";
import { createError } from "../../middleware/errorHandler";
import {
  Automation,
  BusinessPartner,
  Candidate,
  Department,
  Interview,
  Job,
  Placement,
  Submission,
  Task,
} from "../../models";
import { JOB_STAFF_FIELDS, knownTasks, knowsJob } from "../../utils/jobPermissions";
import { applyEdit, remember } from "./changes";
import { changeTeam, loadTeam, nameOf, statusOf } from "./members";
import { actorIn, assertMayChange, assertStillAdministered, findIn } from "./rules";

const theirs = (id: string, ...columns: string[]) => ({ [Op.or]: columns.map((column) => ({ [column]: id })) });

/** What someone still has to do, as conditions on each kind of record. */
const allOpenWork = (id: string) => ({
  jobs: { status: { [Op.ne]: "closed" }, ...theirs(id, ...JOB_STAFF_FIELDS) } as WhereOptions,
  clients: theirs(id, "created_by", "assigned_to") as WhereOptions,
  tasks: { assigned_to: id, status: { [Op.notIn]: ["completed", "cancelled", "not_applicable"] } } as WhereOptions,
  placements: { recruiter_id: id, status: ["active", "on_hold"] } as WhereOptions,
  interviews: { interviewer_id: id, status: "scheduled", scheduled_at: { [Op.gte]: new Date() } } as WhereOptions,
  events: { created_by: id, is_active: true } as WhereOptions,
});

/** The same, without what belongs to confidential jobs the viewer may not know of. */
const openWork = (viewer: Viewer, id: string) => {
  const work = allOpenWork(id);
  const both = (...conditions: WhereOptions[]): WhereOptions => ({ [Op.and]: conditions });
  return {
    ...work,
    jobs: both(work.jobs, knownTo(viewer, "id")),
    placements: both(work.placements, knownTo(viewer, "job_id")),
    tasks: both(work.tasks, knownTasks(viewer)),
  };
};

/** What someone still has to do, for their page and before they are deactivated. */
export const countOpenWork = async (viewer: Viewer, id: string) => {
  const where = openWork(viewer, id);
  const [jobs, clients, tasks, placements, allInterviews, events, allJobs] = await Promise.all([
    Job.count({ where: where.jobs }),
    BusinessPartner.count({ where: where.clients }),
    Task.count({ where: where.tasks }),
    Placement.count({ where: where.placements }),
    Interview.findAll({
      where: where.interviews,
      attributes: ["id", "scheduled_at"],
      include: [
        {
          model: Submission,
          as: "submission",
          attributes: ["id"],
          include: [
            { model: Job, as: "job", attributes: ["id", "title"] },
            { model: Candidate, as: "candidate", attributes: ["first_name", "last_name"] },
          ],
        },
      ],
      order: [["scheduled_at", "ASC"]],
      limit: 50,
    }),
    Automation.count({ where: where.events }),
    Job.count({ where: allOpenWork(id).jobs }),
  ]);
  const interviews = allInterviews.filter(({ submission }) => !submission?.job || knowsJob(submission.job, viewer));
  return {
    jobs,
    /** Confidential jobs, which only an administrator or someone on them can pass on. */
    hidden_jobs: allJobs - jobs,
    clients,
    tasks,
    placements,
    events,
    interviews: interviews.map(({ id, scheduled_at, submission }) => ({
      id,
      scheduled_at,
      job: submission?.job?.title ?? null,
      candidate:
        [submission?.candidate?.first_name, submission?.candidate?.last_name].filter(Boolean).join(" ") || null,
    })),
  };
};

/**
 * Gives someone's open work to a colleague. Who made a record stays as it was;
 * the colleague is put on it where otherwise nobody would be left to look after it.
 */
const handOver = async (
  viewer: Viewer,
  from: string,
  to: string,
  withPlacements: boolean,
  transaction: Transaction,
) => {
  const where = openWork(viewer, from);
  const [jobs, clients, tasks] = await Promise.all([
    Job.findAll({ where: where.jobs, transaction }),
    BusinessPartner.findAll({ where: where.clients, transaction }),
    Task.findAll({ where: where.tasks, transaction }),
  ]);
  for (const job of jobs) {
    if (job.primary_recruiter_id === from) job.primary_recruiter_id = to;
    if (job.account_manager_id === from) job.account_manager_id = to;
    if (job.assigned_to === from || !job.assigned_to) job.assigned_to = to;
    await job.save({ transaction });
  }
  for (const client of clients) {
    if (client.assigned_to === from || !client.assigned_to) await client.update({ assigned_to: to }, { transaction });
  }
  for (const task of tasks) await task.update({ assigned_to: to }, { transaction });
  if (!withPlacements) return;
  const placements = await Placement.findAll({ where: where.placements, transaction });
  for (const placement of placements) await placement.update({ recruiter_id: to }, { transaction });
};

export interface Leaving {
  /** Who leads their team from now on. Left out: their own manager. Null: nobody. */
  reports_to?: string | null;
  work_to?: string | null;
  /** Placements carry the commission along, so that is asked separately. */
  with_placements?: boolean;
}

/** Signs someone out for good. Everything they did stays, under their name. */
export const deactivate = (viewer: Viewer, id: string, { reports_to, work_to, with_placements }: Leaving) =>
  changeTeam(async (transaction) => {
    const team = await loadTeam(transaction);
    const actor = actorIn(team, viewer);
    const person = findIn(team, id);
    const name = nameOf(person);
    if (person === actor.self) throw createError("You can't deactivate your own account", 403);
    if (statusOf(person) === "invited") throw createError(`${name} hasn't joined yet. Withdraw the invitation`, 409);
    if (statusOf(person) === "deactivated") throw createError(`${name} is already deactivated`, 409);
    assertMayChange(actor, person);
    assertStillAdministered(team, new Set([id]));

    const leader = reports_to === undefined ? (person.manager_id ?? null) : reports_to;
    if (leader === id) throw createError(`Choose someone other than ${name} to lead the team`, 409);
    const reports = team.filter(({ manager_id }) => manager_id === id);
    // Whoever takes over from inside the team first moves up to where this person was.
    const successor = reports.find(({ user_id }) => user_id === leader);
    if (successor) await applyEdit(team, actor, successor, { manager_id: person.manager_id ?? null }, transaction);
    for (const report of reports) {
      if (report !== successor) await applyEdit(team, actor, report, { manager_id: leader }, transaction);
    }

    if (work_to) {
      const heir = findIn(team, work_to);
      if (heir === person || statusOf(heir) !== "active") {
        throw createError("The work can only go to someone who is active", 409);
      }
      await handOver(viewer, id, work_to, !!with_placements, transaction);
    }

    await Department.update({ head_id: null }, { where: { head_id: id }, transaction });
    await person.user.update(
      { status: "suspended", session_version: person.user.session_version + 1 },
      { transaction },
    );
    const heir = work_to ? nameOf(findIn(team, work_to)) : null;
    await remember(id, [{ kind: "deactivated", new_value: heir }], actor.self, transaction);
  });

/** Lets someone in again, with the role, department and manager they had. */
export const activate = (viewer: Viewer, id: string) =>
  changeTeam(async (transaction) => {
    const team = await loadTeam(transaction);
    const actor = actorIn(team, viewer);
    const person = findIn(team, id);
    if (statusOf(person) !== "deactivated") throw createError(`${nameOf(person)} is already active`, 409);
    assertMayChange(actor, person);
    const manager = team.find(({ user_id }) => user_id === person.manager_id);
    if (manager && statusOf(manager) === "deactivated") {
      await applyEdit(team, actor, person, { manager_id: null }, transaction);
    }
    await person.user.update({ status: "active" }, { transaction });
    await remember(id, [{ kind: "activated" }], actor.self, transaction);
  });
