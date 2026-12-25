import { Transaction } from "sequelize";
import { Candidate, CandidateResume, sequelize } from "../models";
import { createError } from "../middleware/errorHandler";
import { deleteStoredDocument, uploadDocument } from "./storageService";

// A candidate's résumés, managed by themselves or by a recruiter. The primary
// one is also kept in candidates.resume_url, so the two always change together.

export const listResumes = (candidate: Candidate) =>
  CandidateResume.findAll({
    where: { candidate_id: candidate.id },
    order: [["created_at", "DESC"]],
  });

/** Profiles from before several résumés were possible only have resume_url. */
export const migrateLegacyResume = async (candidate: Candidate) => {
  if (!candidate.resume_url) return;
  const count = await CandidateResume.count({ where: { candidate_id: candidate.id } });
  if (count > 0) return;
  await CandidateResume.create({
    candidate_id: candidate.id,
    file_url: candidate.resume_url,
    file_name: candidate.resume_url.split("/").pop() || "resume",
    is_primary: true,
  });
};

const findResume = async (candidate: Candidate, resumeId: string) => {
  const resume = await CandidateResume.findOne({
    where: { id: resumeId, candidate_id: candidate.id },
  });
  if (!resume) throw createError("Resume not found", 404);
  return resume;
};

const makePrimary = async (candidate: Candidate, resume: CandidateResume, transaction: Transaction) => {
  await CandidateResume.update(
    { is_primary: false },
    { where: { candidate_id: candidate.id, is_primary: true }, transaction },
  );
  await resume.update({ is_primary: true }, { transaction });
  await candidate.update({ resume_url: resume.file_url }, { transaction });
};

/** Stores the file and returns its key. The first résumé becomes the primary one. */
export const addResume = async (candidate: Candidate, file: Express.Multer.File) => {
  await migrateLegacyResume(candidate);
  const { key } = await uploadDocument(file.path, file.filename, file.mimetype);
  await sequelize.transaction(async (transaction) => {
    const count = await CandidateResume.count({ where: { candidate_id: candidate.id }, transaction });
    const resume = await CandidateResume.create(
      { candidate_id: candidate.id, file_url: key, file_name: file.originalname, is_primary: false },
      { transaction },
    );
    if (count === 0) await makePrimary(candidate, resume, transaction);
  });
  return key;
};

export const setPrimaryResume = async (candidate: Candidate, resumeId: string) => {
  const resume = await findResume(candidate, resumeId);
  await sequelize.transaction((transaction) => makePrimary(candidate, resume, transaction));
};

/** Deletes one résumé; the newest remaining one takes over as primary. */
export const deleteResume = async (candidate: Candidate, resumeId: string) => {
  const resume = await findResume(candidate, resumeId);
  await sequelize.transaction(async (transaction) => {
    await resume.destroy({ transaction });
    if (!resume.is_primary) return;
    const next = await CandidateResume.findOne({
      where: { candidate_id: candidate.id },
      order: [["created_at", "DESC"]],
      transaction,
    });
    if (next) await makePrimary(candidate, next, transaction);
    else await candidate.update({ resume_url: null }, { transaction });
  });
  // Only once the record is gone, so a failure can't leave it without its file.
  deleteStoredDocument(resume.file_url).catch(() => {});
};
