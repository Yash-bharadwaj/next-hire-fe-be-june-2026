import { MAX_PAGE_SIZE } from "@/lib/constants";
import { recruiterService, type Task } from "@/services/recruiterService";
import { useApiQuery } from "@/hooks/useApiQuery";

/** What the tasks belong to. Leave empty for all tasks. */
export interface TaskScope {
  job_id?: string;
  submission_id?: string;
  business_partner_id?: string;
  /** Only what this person still has to do. */
  open_work_of?: string;
}

const NO_TASKS: Task[] = [];

export const getTasksKey = (scope: TaskScope) => [
  "tasks",
  scope.job_id ?? null,
  scope.submission_id ?? null,
  scope.business_partner_id ?? null,
  scope.open_work_of ?? null,
];

export const useTasks = (scope: TaskScope, enabled = true) => {
  const { data, ...state } = useApiQuery({
    key: getTasksKey(scope),
    load: async () => (await recruiterService.getTasks({ ...scope, limit: MAX_PAGE_SIZE })).data.tasks,
    enabled,
    failureMessage: "Couldn't load tasks",
  });
  return { ...state, tasks: data ?? NO_TASKS };
};
