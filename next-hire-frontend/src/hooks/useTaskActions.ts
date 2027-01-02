import { useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useConfirm } from "@/hooks/use-confirm";
import { getTasksKey, type TaskScope } from "@/hooks/useTasks";
import { getErrorMessage } from "@/lib/errors";
import { recruiterService, type Task, type TaskStatus } from "@/services/recruiterService";

/** What can be done with the tasks of a list. Every other list of tasks follows. */
export const useTaskActions = ({ job_id, submission_id, business_partner_id, open_work_of }: TaskScope) => {
  const confirm = useConfirm();
  const queryClient = useQueryClient();

  const refreshAll = useCallback(() => queryClient.invalidateQueries({ queryKey: ["tasks"] }), [queryClient]);
  const show = useCallback(
    (change: (tasks: Task[]) => Task[]) =>
      queryClient.setQueryData<Task[]>(
        getTasksKey({ job_id, submission_id, business_partner_id, open_work_of }),
        (known) => known && change(known),
      ),
    [queryClient, job_id, submission_id, business_partner_id, open_work_of],
  );

  const setStatus = useCallback(
    async (task: Task, status: TaskStatus) => {
      try {
        await recruiterService.updateTask(task.id, { status });
        show((tasks) => tasks.map((one) => (one.id === task.id ? { ...one, status } : one)));
        void refreshAll();
      } catch (error) {
        toast.error(getErrorMessage(error, "Couldn't update task"));
      }
    },
    [show, refreshAll],
  );

  const remove = useCallback(
    async (task: Task) => {
      const agreed = await confirm({
        title: "Delete this task?",
        description: `"${task.title}" will be removed for everyone.`,
        confirmText: "Delete",
        variant: "destructive",
      });
      if (!agreed) return;
      try {
        await recruiterService.deleteTask(task.id);
        show((tasks) => tasks.filter((one) => one.id !== task.id));
        void refreshAll();
        toast.success("Task deleted");
      } catch (error) {
        toast.error(getErrorMessage(error, "Couldn't delete task"));
      }
    },
    [confirm, show, refreshAll],
  );

  return { refreshAll, setStatus, remove };
};
