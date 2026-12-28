import { Model, ModelStatic, Op, WhereOptions } from "sequelize";
import { BusinessPartner, Candidate, CandidateResume, Interview, Job, Placement, Submission } from "../models";
import { mayUse } from "../access/permissions";
import type { RecordRule } from "../access/records";
import { RULES } from "../access/rules";
import type { Viewer } from "../access/viewer";
import { createError } from "../middleware/errorHandler";
import { isExternalUrl, toStoredKey } from "./storageService";
import type { StoredAttachment } from "../types/records";

// Attachments are a JSON array in a text column. The LIKE narrows the search
// and the exact comparison afterwards makes the decision, so a wildcard or a
// partial match in the key can't grant access.
const findByAttachment = async <T extends Model & { attachments?: StoredAttachment[] }>(
  model: ModelStatic<T>,
  key: string,
): Promise<T[]> => {
  const fileName = key.split("/").pop()!;
  const records = await model.findAll({
    where: { attachments: { [Op.like]: `%${fileName}%` } } as WhereOptions,
    attributes: ["id", "attachments"],
  });
  return records.filter((record) =>
    (record.attachments || []).some((attachment) => toStoredKey(attachment.url) === key),
  );
};

/**
 * Whether this person may open a stored file. Access follows the record the
 * file is attached to: whoever can see that job, submission, placement,
 * partner or candidate can see its files.
 */
export const canAccessFile = async (viewer: Viewer, key: string): Promise<boolean> => {
  const { userId, role } = viewer;
  if (role === "admin") return true;

  // Uploads are named "<uploader's user id>-<timestamp>.<ext>".
  if (key.split("/").pop()!.startsWith(`${userId}-`)) return true;

  const [resumes, candidates, submissionsByResume] = await Promise.all([
    CandidateResume.findAll({ where: { file_url: key }, attributes: ["candidate_id"] }),
    Candidate.findAll({ where: { resume_url: key }, attributes: ["id"] }),
    Submission.findAll({ where: { resume_url: key }, attributes: ["id"] }),
  ]);
  const candidateIds = [
    ...resumes.map((resume) => resume.candidate_id),
    ...candidates.map((candidate) => candidate.id),
  ];

  // Whoever sees a candidate sees the résumés. These are of candidates that their company knows of.
  if (role === "recruiter" && candidateIds.length > 0 && mayUse(viewer, "candidate.view")) return true;

  if (role === "candidate" || role === "vendor") {
    const mine = role === "candidate" ? { user_id: userId } : { created_by: userId };
    if (candidateIds.length > 0) {
      const owned = await Candidate.count({ where: { id: { [Op.in]: candidateIds }, ...mine } });
      if (owned > 0) return true;
    }
  }

  // Whoever may open the record a file is on may open the file.
  const opensOne = async (rule: RecordRule, records: { id: string }[]) => {
    for (const { id } of records) if (await rule.isAllowed(viewer, id)) return true;
    return false;
  };
  return (
    (await opensOne(RULES["submission.view"], submissionsByResume)) ||
    (await opensOne(RULES["submission.view"], await findByAttachment(Submission, key))) ||
    (await opensOne(RULES["interview.view"], await findByAttachment(Interview, key))) ||
    (await opensOne(RULES["placement.view"], await findByAttachment(Placement, key))) ||
    (await opensOne(RULES["job.openAsStaff"], await findByAttachment(Job, key))) ||
    (await opensOne(RULES["client.view"], await findByAttachment(BusinessPartner, key)))
  );
};

/**
 * Check a file reference sent by the client before saving it on a record.
 * Without this, anyone could save another person's file key on their own
 * record and so gain access to it.
 */
export const assertUsableFileReference = async (viewer: Viewer | undefined, value: unknown): Promise<void> => {
  if (value === undefined || value === null || value === "") return;
  if (typeof value !== "string") throw createError("Invalid file link", 400);

  const key = toStoredKey(value);
  if (key) {
    if (viewer && (await canAccessFile(viewer, key))) return;
    throw createError("You do not have access to this file", 403);
  }
  if (!isExternalUrl(value)) throw createError("Enter a full link starting with https://", 400);
};
