import { col, fn, Model, ModelStatic, Op } from "sequelize";
import { acrossCompanies } from "../config/company";
import { perDatabase } from "../config/database";

// Highest number handed out by this process, per prefix. Two records created
// at the same moment would otherwise both read the same "last" number.
const lastIssued = perDatabase(() => new Map<string, number>());

/**
 * Next human-readable record number, e.g. nextRecordNumber(Job, "job_id", "JOB-2026-", 3).
 * Continues from the highest number in use rather than counting rows, so
 * deleting a record never makes the next one repeat an existing number.
 */
export const nextRecordNumber = async (
  model: ModelStatic<Model>,
  field: string,
  prefix: string,
  width: number,
): Promise<string> => {
  // No number is given twice, whichever company it goes to.
  const last = (await acrossCompanies(() =>
    model.findOne({
      where: { [field]: { [Op.like]: `${prefix}%` } },
      attributes: [field],
      // Longest first: as text, "JOB-2026-999" sorts after "JOB-2026-1000".
      order: [
        [fn("LENGTH", col(field)), "DESC"],
        [field, "DESC"],
      ],
      raw: true,
    }),
  )) as unknown as Record<string, unknown> | null;
  const highest = last ? parseInt(String(last[field]).slice(prefix.length), 10) || 0 : 0;
  const key = `${model.name}:${prefix}`;
  const next = Math.max(highest, lastIssued().get(key) ?? 0) + 1;
  lastIssued().set(key, next);
  return `${prefix}${String(next).padStart(width, "0")}`;
};
