import { memo } from "react";
import { Link } from "react-router-dom";
import { Pencil, Trash2 } from "lucide-react";
import { IconButton } from "@/components/shared/IconButton";
import { OptionSelect } from "@/components/shared/OptionSelect";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Checkbox } from "@/components/ui/checkbox";
import { isAllowed } from "@/lib/access";
import { formatDay, formatPersonName } from "@/lib/format";
import { statusOptions } from "@/lib/status";
import { formatDue, taskContext } from "@/lib/tasks";
import { cn } from "@/lib/utils";
import type { Task, TaskStatus } from "@/services/recruiterService";

const STATUSES = statusOptions("task");

interface TaskRowProps {
  task: Task;
  /** False only shows it. */
  canEdit?: boolean;
  /** Names the record it belongs to, where tasks of several records stand together. */
  withRecord?: boolean;
  onSetStatus: (task: Task, status: TaskStatus) => void;
  onEdit: (id: string) => void;
  onDelete: (task: Task) => void;
}

/** One task of a list. */
export const TaskRow = memo(
  ({ task, canEdit = true, withRecord = false, onSetStatus, onEdit, onDelete }: TaskRowProps) => {
    const isDone = task.status === "completed";
    const canManage = canEdit && isAllowed(task, "task.manage");
    const { icon: RecordIcon, label, path } = taskContext(task);

    return (
      <div className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-border p-4 transition-shadow hover:shadow-sm">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          {canManage && (
            <Checkbox
              className="mt-1"
              aria-label={isDone ? `Reopen ${task.title}` : `Complete ${task.title}`}
              checked={isDone}
              onCheckedChange={() => onSetStatus(task, isDone ? "not_started" : "completed")}
            />
          )}
          <div className="min-w-0">
            <h3
              className={cn(
                "font-semibold [overflow-wrap:anywhere]",
                isDone ? "text-muted-foreground line-through" : "text-foreground",
              )}
            >
              {task.title}
            </h3>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
              <span>Due: {formatDue(task)}</span>
              {task.planned_completion_date && <span>Planned: {formatDay(task.planned_completion_date)}</span>}
              {task.assignee && <span>Assigned to: {formatPersonName(task.assignee)}</span>}
              {withRecord && path && (
                <Link to={path} className="inline-flex min-w-0 items-center gap-1 text-blue-700 hover:underline">
                  <RecordIcon className="size-4 shrink-0" />
                  <span className="truncate">{label}</span>
                </Link>
              )}
            </div>
            {task.description && (
              <p className="mt-1 whitespace-pre-wrap text-sm text-muted-foreground">{task.description}</p>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge kind="priority" value={task.priority} />
          {canManage ? (
            <>
              <OptionSelect
                className="h-8 w-36 text-xs"
                aria-label="Task Status"
                value={task.status}
                onChange={(status) => onSetStatus(task, status as TaskStatus)}
                options={STATUSES}
              />
              <IconButton label="Edit" icon={Pencil} variant="outline" onClick={() => onEdit(task.id)} />
              <IconButton label="Delete" icon={Trash2} danger variant="outline" onClick={() => onDelete(task)} />
            </>
          ) : (
            <StatusBadge kind="task" value={task.status} />
          )}
        </div>
      </div>
    );
  },
);
TaskRow.displayName = "TaskRow";
