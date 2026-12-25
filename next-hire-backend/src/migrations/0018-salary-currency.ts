import { DataTypes, Op } from "sequelize";
import { AutomationEvent, AutomationRun, Job, Notification, Submission } from "../models";
import { addColumnIfMissing, type Migration } from ".";

/** What jobs were called while the integrations were tried out. They have proper names by now. */
const OLD_NAME = /(test: )?(integration|webhook) test\b[^,()]*?(?=$|[,()]| out\b)/i;
const isOld = (field: string) => ({
  [Op.or]: ["%ntegration test%", "%ebhook test%"].map((text) => ({ [field]: { [Op.like]: text } })),
});

const titleOf = async (module: string, id: string) => {
  const submission =
    module === "submission" ? await Submission.findByPk(id, { attributes: ["id", "job_id"] }) : undefined;
  const job = await Job.findByPk(submission?.job_id ?? id, { attributes: ["id", "title"] });
  return job && !OLD_NAME.test(job.title) ? job.title : "Job";
};

/** The currency of a candidate's salaries, which were in dollars until now. Old activity gets today's job names. */
export const salaryCurrency: Migration = {
  id: "0018-salary-currency",
  up: async () => {
    await addColumnIfMissing("candidates", "salary_currency", {
      type: DataTypes.STRING(3),
      allowNull: false,
      defaultValue: "USD",
    });
    for (const event of await AutomationEvent.findAll({ where: isOld("record_label") })) {
      const name = await titleOf(event.module, event.record_id);
      const record_label = event.record_label!.replace(OLD_NAME, () => name);
      await event.update({ record_label }, { hooks: false });
      await AutomationRun.update({ record_label }, { where: { event_id: event.id }, hooks: false });
    }
    for (const run of await AutomationRun.findAll({ where: isOld("record_label") })) {
      const name = await titleOf("job", run.record_id);
      const record_label = run.record_label.replace(OLD_NAME, () => name);
      await run.update({ record_label }, { hooks: false });
    }
    for (const notice of await Notification.findAll({ where: isOld("title") })) {
      const name = await titleOf(notice.module, notice.record_id);
      const title = notice.title.replace(OLD_NAME, () => name);
      await notice.update({ title }, { hooks: false });
    }
  },
};
