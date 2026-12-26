import { literal, Op } from "sequelize";

/**
 * Whom the team finds: people with an account of their own, and those whom a
 * vendor put forward for a job. The rest of a vendor's pool stays with the
 * vendor, and a sign-up that was never finished is nobody yet. The query calls
 * its candidates `c`.
 */
export const JOIN_FINDABLE = `JOIN users u ON u.id = c.user_id AND u.role = 'candidate'
  AND (u.email_verified OR EXISTS (SELECT 1 FROM submissions s WHERE s.candidate_id = c.id))`;

/** The same as a condition on candidates. */
export const findableCandidates = () => ({
  id: { [Op.in]: literal(`(SELECT c.id FROM candidates c ${JOIN_FINDABLE})`) },
});
