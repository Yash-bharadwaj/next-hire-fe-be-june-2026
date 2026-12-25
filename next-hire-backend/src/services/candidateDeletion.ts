import {
  AutomationEvent,
  AutomationRun,
  CalendarEvent,
  Candidate,
  CandidateResume,
  CandidateSkill,
  Education,
  Experience,
  Notification,
  SavedJob,
  SentEmail,
  Submission,
  Ticket,
  User,
  sequelize,
} from "../models";
import { createError } from "../middleware/errorHandler";
import { deleteStoredDocument } from "./storageService";

/** Has signed in, or confirmed the email later on. One a recruiter adds counts as confirmed from the start. */
const usesAccount = ({ last_login_at, email_verified_at, created_at }: User) =>
  !!last_login_at || (!!email_verified_at && email_verified_at.getTime() - created_at!.getTime() > 60_000);

/**
 * Refuses for someone who uses the account themselves or has applied to a job.
 * Otherwise removes a candidate with their account, everything kept for them, and their files.
 */
export const deleteCandidateRecords = async (candidate: Candidate): Promise<void> => {
  const ofCandidate = { candidate_id: candidate.id };
  const [user, resumes, submissions] = await Promise.all([
    User.findByPk(candidate.user_id, {
      attributes: ["profile_image_url", "last_login_at", "email_verified_at", "created_at"],
    }),
    CandidateResume.findAll({ where: ofCandidate, attributes: ["file_url"] }),
    Submission.count({ where: ofCandidate }),
  ]);
  if (user && usesAccount(user))
    throw createError("This person has their own account now, so they can't be removed", 409);
  if (submissions > 0) throw createError("Cannot delete a candidate with existing submissions", 409);
  const files = new Set([...resumes.map(({ file_url }) => file_url), candidate.resume_url, user?.profile_image_url]);

  await sequelize.transaction(async (transaction) => {
    await CandidateSkill.destroy({ where: ofCandidate, transaction });
    await Experience.destroy({ where: ofCandidate, transaction });
    await Education.destroy({ where: ofCandidate, transaction });
    await CandidateResume.destroy({ where: ofCandidate, transaction });
    await SentEmail.destroy({ where: ofCandidate, transaction });
    await SavedJob.destroy({ where: { user_id: candidate.user_id }, transaction });
    await CalendarEvent.destroy({ where: { created_by: candidate.user_id }, transaction });
    await Ticket.destroy({ where: { reporter_id: candidate.user_id }, transaction });
    // Earlier events and what automations sent hold their details too.
    await AutomationRun.destroy({ where: { record_id: candidate.id }, transaction });
    await AutomationEvent.destroy({ where: { record_id: candidate.id }, transaction });
    await Notification.destroy({ where: { record_id: candidate.id }, transaction });
    await candidate.destroy({ transaction });
    await User.destroy({ where: { id: candidate.user_id }, transaction });
  });
  // Only once the records are gone, so a failure can't leave a profile without its files.
  files.forEach((file) => file && deleteStoredDocument(file).catch(() => {}));
};
