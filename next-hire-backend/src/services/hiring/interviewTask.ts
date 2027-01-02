import type { Transaction } from "sequelize";
import { Candidate, Job, Submission, Task, type Interview } from "../../models";

/*
 * Every planned interview is also a task of the recruiter who planned it, due
 * when it takes place, so that it stands on their home page. It follows the
 * interview. A task that was ticked off by hand before stays that way.
 */

const LONGEST_TITLE = 200;

const titleFor = async (submissionId: string, transaction: Transaction) => {
  const submission = await Submission.findByPk(submissionId, {
    attributes: ["id", "job_id"],
    include: [
      { model: Job, as: "job", attributes: ["title"] },
      { model: Candidate, as: "candidate", attributes: ["first_name", "last_name"] },
    ],
    transaction,
  });
  const { candidate, job } = submission ?? {};
  const name = [candidate?.first_name, candidate?.last_name].filter(Boolean).join(" ") || "a candidate";
  return `Interview: ${name}${job ? ` for ${job.title}` : ""}`.slice(0, LONGEST_TITLE);
};

const STATUS: Partial<Record<Interview["status"], Task["status"]>> = {
  completed: "completed",
  cancelled: "not_applicable",
  no_show: "not_applicable",
};

/** Makes the task of an interview, or brings it up to date. */
export const followWithTask = async (interview: Interview, recruiterId: string, transaction: Transaction) => {
  const task = await Task.findOne({ where: { interview_id: interview.id }, transaction });
  const isPlanned = interview.status === "scheduled";
  const due_date = new Date(interview.scheduled_at);
  if (!task) {
    // One that is over, and was written down afterwards, is nothing to do.
    if (!isPlanned || due_date < new Date()) return;
    await Task.create(
      {
        title: await titleFor(interview.submission_id, transaction),
        assigned_to: recruiterId,
        created_by: recruiterId,
        priority: "high",
        due_date,
        submission_id: interview.submission_id,
        interview_id: interview.id,
      },
      { transaction },
    );
    return;
  }
  const isMoved = new Date(task.due_date ?? 0).getTime() !== due_date.getTime();
  const isPlannedAgain = isPlanned && task.status === "not_applicable";
  await task.update(
    {
      due_date,
      ...(isPlanned && (isMoved || isPlannedAgain) ? { status: "not_started" as const } : {}),
      ...(STATUS[interview.status] && task.status !== "completed" ? { status: STATUS[interview.status] } : {}),
    },
    { transaction },
  );
};
