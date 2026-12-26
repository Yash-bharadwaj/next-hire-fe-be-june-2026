import type { Request } from "express";
import { Op, type WhereOptions } from "sequelize";
import { mayUse } from "../../access/permissions";
import { covers, knownTo, type Viewer } from "../../access/viewer";
import { createError } from "../../middleware/errorHandler";
import type { Conditions } from "../../types/records";
import { JOB_STAFF_FIELDS, knownTasks } from "../../utils/jobPermissions";
import { isUuid } from "../../utils/uuid";

/*
 * What someone still has to do. The numbers on their page and the lists behind
 * those numbers both follow from here, so they can't tell different things.
 */

const theirs = (id: string, ...columns: string[]) => ({ [Op.or]: columns.map((column) => ({ [column]: id })) });

/** What someone still has to do, as conditions on each kind of record. */
export const allOpenWork = (id: string) => ({
  jobs: { status: { [Op.ne]: "closed" }, ...theirs(id, ...JOB_STAFF_FIELDS) } as WhereOptions,
  clients: theirs(id, "created_by", "assigned_to") as WhereOptions,
  tasks: { assigned_to: id, status: { [Op.notIn]: ["completed", "cancelled", "not_applicable"] } } as WhereOptions,
  placements: { recruiter_id: id, status: ["active", "on_hold"] } as WhereOptions,
  interviews: { interviewer_id: id, status: "scheduled", scheduled_at: { [Op.gte]: new Date() } } as WhereOptions,
  events: { created_by: id, is_active: true } as WhereOptions,
});

/** The same, without what belongs to confidential jobs the viewer may not know of. */
export const openWork = (viewer: Viewer, id: string) => {
  const work = allOpenWork(id);
  const both = (...conditions: WhereOptions[]): WhereOptions => ({ [Op.and]: conditions });
  return {
    ...work,
    jobs: both(work.jobs, knownTo(viewer, "id")),
    placements: both(work.placements, knownTo(viewer, "job_id")),
    tasks: both(work.tasks, knownTasks(viewer)),
  };
};

/**
 * `?open_work_of=<person>` on a list keeps what the number on that person's
 * page counts. It comes on top of what the list shows this viewer anyway.
 */
export const openWorkAsked = (
  { query, user }: Pick<Request, "query"> & { user?: Viewer },
  kind: keyof ReturnType<typeof openWork>,
): Conditions[] => {
  const id = query.open_work_of;
  if (!id) return [];
  if (!isUuid(id)) throw createError("Choose whose open work to show", 400);
  if (!user || !(mayUse(user, "team.manage") || covers(user, id))) {
    throw createError("This person's work isn't yours to see", 403);
  }
  return [openWork(user, id)[kind] as Conditions];
};
