import { Candidate, Placement } from "../models";
import type { Migration } from ".";

/**
 * Whoever works in a placement isn't available. New hires get that by
 * themselves (`syncAvailability`), those from before still said "available".
 */
export const hiredCandidates: Migration = {
  id: "0020-hired-candidates",
  up: async () => {
    const active = await Placement.findAll({ where: { status: "active" }, attributes: ["candidate_id"] });
    await Candidate.update(
      { availability_status: "not_available" },
      { where: { id: active.map(({ candidate_id }) => candidate_id), availability_status: "available" }, hooks: false },
    );
  },
};
