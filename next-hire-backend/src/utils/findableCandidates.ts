import { literal, Op } from "sequelize";
import { currentCompany } from "../config/company";
import { ownedSql } from "../models/ownership";

/**
 * Whom the team finds: people with an account of their own, and those whom a
 * vendor put forward for a job. The rest of a vendor's pool stays with the
 * vendor, and a sign-up that was never finished is nobody yet. For a company
 * these are only those it knows of. The query calls its candidates `c`.
 */
export const joinFindable = () => {
  const company = currentCompany();
  return `JOIN users u ON u.id = c.user_id AND u.role = 'candidate'
    AND (u.email_verified OR EXISTS (SELECT 1 FROM submissions s WHERE s.candidate_id = c.id))
    ${company ? `AND c.id IN (${ownedSql.candidates(company)})` : ""}`;
};

/** The same as a condition on candidates. */
export const findableCandidates = () => ({
  id: { [Op.in]: literal(`(SELECT c.id FROM candidates c ${joinFindable()})`) },
});
