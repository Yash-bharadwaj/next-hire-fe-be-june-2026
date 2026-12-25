import { col, fn, Op } from "sequelize";
import type { CountRow } from "../types/records";
import { Submission, type Job } from "../models";

/** Number of submissions per job or candidate, in one query for a whole page. */
export const countSubmissionsBy = async (
  field: "job_id" | "candidate_id",
  ids: string[],
  where: Record<string, unknown> = {},
): Promise<Map<string, number>> => {
  if (ids.length === 0) return new Map();
  const rows = (await Submission.findAll({
    attributes: [field, [fn("COUNT", col("id")), "count"]],
    where: { ...where, [field]: { [Op.in]: ids } },
    group: [field],
    raw: true,
  })) as unknown as CountRow<"job_id" | "candidate_id">[];
  return new Map(rows.map((row) => [String(row[field]), Number(row.count)]));
};

/** One page of jobs, each with how many people have applied. */
export const withSubmissionCounts = async (jobs: Job[]) => {
  const countByJobId = await countSubmissionsBy(
    "job_id",
    jobs.map((job) => job.id),
  );
  return jobs.map((job) => ({ ...(job.toJSON() as Job), submission_count: countByJobId.get(job.id) ?? 0 }));
};
