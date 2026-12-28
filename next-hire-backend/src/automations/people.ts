import { Candidate, Job, Recruiter, User } from "../models";

export interface KnownPerson {
  id: string;
  name: string;
  email: string;
}

/** Someone in the team, unless their account was closed. */
export const findTeamMember = async (id: string): Promise<KnownPerson | undefined> => {
  const user = await User.findOne({
    where: { id, role: "recruiter", status: "active" },
    attributes: ["id", "email"],
    // Accounts are of the whole app. Only with a profile of their company they are colleagues.
    include: [{ model: Recruiter, as: "recruiterProfile", attributes: ["first_name", "last_name"], required: true }],
  });
  if (!user) return undefined;
  const { first_name, last_name } = user.recruiterProfile ?? {};
  const email = user.email!;
  return { id: user.id, email, name: [first_name, last_name].filter(Boolean).join(" ") || email };
};

/** Who works on a job: its main recruiter, else who it is assigned to, else who made it. */
export const findRecruiter = async (jobId: string): Promise<KnownPerson | undefined> => {
  const job = await Job.findByPk(jobId, { attributes: ["primary_recruiter_id", "assigned_to", "created_by"] });
  for (const id of [job?.primary_recruiter_id, job?.assigned_to, job?.created_by]) {
    const person = id && (await findTeamMember(id));
    if (person) return person;
  }
  return undefined;
};

export const findCandidateEmail = async (candidateId: string): Promise<string | undefined> => {
  const candidate = await Candidate.findByPk(candidateId, {
    attributes: ["id"],
    include: [{ model: User, as: "user", attributes: ["email"] }],
  });
  return candidate?.user?.email ?? undefined;
};
