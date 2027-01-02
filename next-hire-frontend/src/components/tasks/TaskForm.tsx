import { InlineForm } from "@/components/shared/InlineForm";
import { useAction } from "@/hooks/useAction";
import { useTeamMembers } from "@/hooks/useTeamMembers";
import { taskFields } from "@/lib/tasks";
import { withoutEmpty } from "@/lib/valueForm";
import {
  recruiterService,
  type CreateTaskRequest,
  type Task,
  type UpdateTaskRequest,
} from "@/services/recruiterService";

interface TaskFormProps {
  /** The task to change. Without one, it adds a task. */
  task?: Task;
  /** The record that a new task belongs to. */
  scope?: Pick<CreateTaskRequest, "job_id" | "submission_id" | "business_partner_id">;
  onSaved: () => unknown;
  onClose: () => void;
}

/** Adds or changes a task in the place where it stands. */
export const TaskForm = ({ task, scope, onSaved, onClose }: TaskFormProps) => {
  const team = useTeamMembers();
  const { busy, runAndConfirm } = useAction();

  const handleSave = async (values: Record<string, unknown>) => {
    const saved = await runAndConfirm(
      () =>
        task
          ? recruiterService.updateTask(task.id, values as UpdateTaskRequest)
          : recruiterService.createTask({ ...scope, ...(withoutEmpty(values) as unknown as CreateTaskRequest) }),
      task
        ? { success: "Task updated", failure: "Couldn't update task" }
        : { success: "Task added", failure: "Couldn't add task" },
    );
    if (!saved) return false;
    await onSaved();
    onClose();
    return true;
  };

  return (
    <div className="rounded-lg border border-border p-4">
      <InlineForm
        label={task ? "Edit Task" : "Add Task"}
        confirmText={task ? "Save Task" : "Add Task"}
        fields={taskFields(team, task)}
        record={task}
        busy={busy}
        onSave={handleSave}
        onCancel={onClose}
      />
    </div>
  );
};
