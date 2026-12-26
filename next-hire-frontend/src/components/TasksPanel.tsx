import { isAllowed } from "@/lib/access";
import { getErrorMessage } from "@/lib/errors";
import { FilterSelect } from "@/components/shared/FilterBar";
import { Field } from "@/components/shared/Field";
import { DatePicker } from "@/components/shared/DatePicker";
import { EmptyState, ErrorState } from "@/components/shared/States";
import { RefreshButton } from "@/components/shared/RefreshButton";
import { IconButton } from "@/components/shared/IconButton";
import { SearchInput } from "@/components/shared/SearchInput";
import { getStatusLabel } from "@/lib/status";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { forwardRef, memo, useCallback, useMemo, useState, type ComponentPropsWithoutRef, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Calendar as CalendarIcon, CheckSquare, Plus, Trash2, User, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { RowsSkeleton } from "@/components/Skeletons";
import { useConfirm } from "@/hooks/use-confirm";
import { getTasksKey, useTasks, type TaskScope } from "@/hooks/useTasks";
import { useTeamMembers } from "@/hooks/useTeamMembers";
import { formatDay, formatPersonName, parseDay, toDayValue } from "@/lib/format";
import {
  recruiterService,
  TASK_STATUS_OPTIONS,
  type Task,
  type TaskPriority,
  type TaskStatus,
  type TeamMember,
  type UpdateTaskRequest,
} from "@/services/recruiterService";

const PRIORITIES: TaskPriority[] = ["high", "medium", "low"];

const SORT_LABELS = {
  due_date: "Due Date",
  priority: "Priority",
  status: "Status",
  assignee: "Assignee",
  newest: "Newest",
};
type TaskSort = keyof typeof SORT_LABELS;

const SHOW_OPTIONS = [
  { value: "pending", label: "Pending" },
  ...TASK_STATUS_OPTIONS.map((status) => ({ value: status, label: getStatusLabel("task", status) })),
  ...PRIORITIES.map((priority) => ({ value: priority, label: `${getStatusLabel("priority", priority)} Priority` })),
];

const byText = (a?: string | null, b?: string | null) => (a ?? "").localeCompare(b ?? "");

const compareTasks: Record<TaskSort, (a: Task, b: Task) => number> = {
  // Tasks without a due date go last.
  due_date: (a, b) => byText(a.due_date ?? "9999", b.due_date ?? "9999"),
  priority: (a, b) => PRIORITIES.indexOf(a.priority) - PRIORITIES.indexOf(b.priority),
  status: (a, b) => Number(a.status === "completed") - Number(b.status === "completed"),
  assignee: (a, b) => byText(formatPersonName(a.assignee), formatPersonName(b.assignee)),
  newest: (a, b) => byText(b.created_at, a.created_at),
};

// "pending" covers every status that isn't completed.
const matchesFilter = (task: Task, filter: string) =>
  filter === "all" ||
  task.status === filter ||
  task.priority === filter ||
  (filter === "pending" && task.status !== "completed");

const TeamMemberOptions = ({ members }: { members: TeamMember[] }) => (
  <>
    {members.map((member) => (
      <SelectItem key={member.id} value={member.id}>
        {formatPersonName(member)}
      </SelectItem>
    ))}
  </>
);

const EMPTY_TASK = {
  title: "",
  description: "",
  priority: "medium" as TaskPriority,
  due_date: "",
  planned_completion_date: "",
  assigned_to: "",
};

interface AddTaskDialogProps {
  scope: TaskScope;
  teamMembers: TeamMember[];
  onAdded: () => void;
}

const AddTaskDialog = ({ scope, teamMembers, onAdded }: AddTaskDialogProps) => {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [task, setTask] = useState(EMPTY_TASK);
  const change = (changes: Partial<typeof EMPTY_TASK>) => setTask((current) => ({ ...current, ...changes }));

  const handleAdd = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      await recruiterService.createTask({
        ...scope,
        title: task.title.trim(),
        priority: task.priority,
        due_date: task.due_date || undefined,
        planned_completion_date: task.planned_completion_date || undefined,
        description: task.description || undefined,
        assigned_to: task.assigned_to || undefined,
      });
      toast.success("Task added");
      setTask(EMPTY_TASK);
      setOpen(false);
      onAdded();
    } catch (err) {
      toast.error(getErrorMessage(err, "Couldn't add task"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm">
          <Plus />
          Add Task
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add Task</DialogTitle>
          <DialogDescription>Give it a title, a person and a day.</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleAdd} className="flex flex-col gap-3">
          <Input
            autoFocus
            aria-label="Task Title"
            placeholder="Task title"
            value={task.title}
            onChange={(e) => change({ title: e.target.value })}
          />
          <div className="grid grid-cols-2 gap-3">
            <Field label="Due Date" htmlFor="task-due-date">
              <DatePicker id="task-due-date" value={task.due_date} onChange={(value) => change({ due_date: value })} />
            </Field>
            <Field label="Planned Completion Date" htmlFor="task-planned-date">
              <DatePicker
                id="task-planned-date"
                value={task.planned_completion_date}
                onChange={(value) => change({ planned_completion_date: value })}
              />
            </Field>
          </div>
          <Select value={task.priority} onValueChange={(value) => change({ priority: value as TaskPriority })}>
            <SelectTrigger aria-label="Priority">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PRIORITIES.map((priority) => (
                <SelectItem key={priority} value={priority}>
                  {getStatusLabel("priority", priority)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={task.assigned_to} onValueChange={(value) => change({ assigned_to: value })}>
            <SelectTrigger aria-label="Assign To">
              <SelectValue placeholder="Assign to (optional)" />
            </SelectTrigger>
            <SelectContent>
              <TeamMemberOptions members={teamMembers} />
            </SelectContent>
          </Select>
          <Textarea
            aria-label="Comments"
            placeholder="Comments (optional)"
            value={task.description}
            onChange={(e) => change({ description: e.target.value })}
            rows={2}
          />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={!task.title.trim()} loading={saving}>
              Add Task
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

interface RowActionProps extends ComponentPropsWithoutRef<typeof Button> {
  label: string;
  icon: LucideIcon;
}

const RowAction = forwardRef<HTMLButtonElement, RowActionProps>(({ label, icon: Icon, ...props }, ref) => (
  <IconButton label={label} icon={Icon} ref={ref} variant="outline" {...props} />
));
RowAction.displayName = "RowAction";

interface TaskRowProps {
  task: Task;
  teamMembers: TeamMember[];
  onUpdate: (task: Task, changes: UpdateTaskRequest, success?: string) => Promise<void>;
  onDelete: (task: Task) => void;
}

const TaskRow = memo(({ task, teamMembers, onUpdate, onDelete }: TaskRowProps) => {
  const [editing, setEditing] = useState<"date" | "assignee" | null>(null);
  const completed = task.status === "completed";
  const canManage = isAllowed(task, "task.manage");

  return (
    <div className="border border-green-200 rounded-lg p-4 hover:shadow-md transition-shadow">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3 min-w-0">
          <Checkbox
            aria-label={completed ? `Reopen ${task.title}` : `Complete ${task.title}`}
            checked={completed}
            disabled={!canManage}
            onCheckedChange={() => onUpdate(task, { status: completed ? "not_started" : "completed" })}
            className="data-[state=checked]:bg-green-600 data-[state=checked]:border-green-600"
          />
          <div className="min-w-0">
            <h4
              className={`font-semibold truncate ${completed ? "line-through text-muted-foreground" : "text-foreground"}`}
            >
              {task.title}
            </h4>
            <div className="flex items-center gap-x-3 flex-wrap text-sm text-muted-foreground">
              <span>Due: {formatDay(task.due_date)}</span>
              {task.planned_completion_date && <span>Planned: {formatDay(task.planned_completion_date)}</span>}
              {task.assignee && <span>Assigned to: {formatPersonName(task.assignee)}</span>}
            </div>
            {task.description && (
              <p className="text-sm text-muted-foreground mt-1 whitespace-pre-wrap">{task.description}</p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0 flex-wrap">
          <StatusBadge kind="priority" value={task.priority} />

          <Select
            disabled={!canManage}
            value={task.status}
            onValueChange={(status) => onUpdate(task, { status: status as TaskStatus })}
          >
            <SelectTrigger className="h-8 w-36 text-xs" aria-label="Task status">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {TASK_STATUS_OPTIONS.map((status) => (
                <SelectItem key={status} value={status}>
                  {getStatusLabel("task", status)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {canManage && (
            <>
              <Popover open={editing === "date"} onOpenChange={(open) => setEditing(open ? "date" : null)}>
                <PopoverTrigger asChild>
                  <RowAction label="Reschedule" icon={CalendarIcon} className="text-blue-600 hover:bg-blue-50" />
                </PopoverTrigger>
                <PopoverContent aria-label="Choose a date" className="w-auto p-0">
                  <Calendar
                    mode="single"
                    defaultMonth={parseDay(task.due_date)}
                    selected={parseDay(task.due_date)}
                    onSelect={(date) => {
                      if (!date) return;
                      setEditing(null);
                      onUpdate(task, { due_date: toDayValue(date) }, "Task rescheduled");
                    }}
                    initialFocus
                  />
                </PopoverContent>
              </Popover>

              <RowAction
                label="Reassign"
                icon={User}
                className="text-purple-600 hover:bg-purple-50"
                onClick={() => setEditing("assignee")}
              />
              <Dialog open={editing === "assignee"} onOpenChange={(open) => setEditing(open ? "assignee" : null)}>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>Reassign Task</DialogTitle>
                    <DialogDescription>Choose who should do this task.</DialogDescription>
                  </DialogHeader>
                  <Select
                    value={task.assigned_to ?? ""}
                    onValueChange={(memberId) => {
                      setEditing(null);
                      onUpdate(task, { assigned_to: memberId }, "Task reassigned");
                    }}
                  >
                    <SelectTrigger aria-label="Assignee">
                      <SelectValue placeholder="Select assignee" />
                    </SelectTrigger>
                    <SelectContent>
                      <TeamMemberOptions members={teamMembers} />
                    </SelectContent>
                  </Select>
                </DialogContent>
              </Dialog>

              <RowAction
                label="Delete"
                icon={Trash2}
                className="text-red-600 hover:bg-red-50"
                onClick={() => onDelete(task)}
              />
            </>
          )}
        </div>
      </div>
    </div>
  );
});
TaskRow.displayName = "TaskRow";

interface TasksPanelProps {
  title: string;
  scope: TaskScope;
  emptyText: string;
}

/** The to-do list of a job, submission or partner: add, filter, sort, reassign. */
export const TasksPanel = ({ title, scope, emptyText }: TasksPanelProps) => {
  const confirm = useConfirm();
  const queryClient = useQueryClient();
  const teamMembers = useTeamMembers();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [sort, setSort] = useState<TaskSort>("due_date");

  const { tasks, loading, refreshing, error, refresh } = useTasks(scope);
  const { job_id, submission_id, business_partner_id } = scope;
  const key = useMemo(
    () => getTasksKey({ job_id, submission_id, business_partner_id }),
    [job_id, submission_id, business_partner_id],
  );
  const completedCount = tasks.filter((task) => task.status === "completed").length;

  const visibleTasks = useMemo(() => {
    const term = search.trim().toLowerCase();
    return tasks
      .filter((task) => matchesFilter(task, filter))
      .filter((task) => `${task.title} ${formatPersonName(task.assignee) ?? ""}`.toLowerCase().includes(term))
      .sort(compareTasks[sort]);
  }, [tasks, search, filter, sort]);

  const handleUpdate = useCallback(
    async (task: Task, changes: UpdateTaskRequest, success?: string) => {
      try {
        await recruiterService.updateTask(task.id, changes);
        queryClient.setQueryData<Task[]>(key, (current) =>
          current?.map((item) => (item.id === task.id ? { ...item, ...changes } : item)),
        );
        if (success) toast.success(success);
        if (changes.assigned_to) await refresh();
      } catch (err) {
        toast.error(getErrorMessage(err, "Couldn't update task"));
      }
    },
    [key, queryClient, refresh],
  );

  const handleDelete = useCallback(
    async (task: Task) => {
      const confirmed = await confirm({
        title: "Delete this task?",
        description: `"${task.title}" will be removed for everyone.`,
        confirmText: "Delete",
        variant: "destructive",
      });
      if (!confirmed) return;
      try {
        await recruiterService.deleteTask(task.id);
        queryClient.setQueryData<Task[]>(key, (current) => current?.filter((item) => item.id !== task.id));
        toast.success("Task deleted");
      } catch (err) {
        toast.error(getErrorMessage(err, "Couldn't delete task"));
      }
    },
    [confirm, key, queryClient],
  );

  return (
    <Card className="card-gradient border-green-200/50 shadow-lg">
      <CardHeader>
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-4 flex-wrap">
            <CardTitle>{title}</CardTitle>
            <div className="flex items-center gap-4 text-sm">
              <span className="text-green-600">Total: {tasks.length}</span>
              <span className="text-blue-600">Completed: {completedCount}</span>
              <span className="text-orange-600">Pending: {tasks.length - completedCount}</span>
            </div>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <SearchInput value={search} onChange={setSearch} placeholder="Search tasks..." className="w-44" />
            <FilterSelect
              label="Show"
              allLabel="All Tasks"
              value={filter}
              onChange={setFilter}
              options={SHOW_OPTIONS}
              className="sm:w-40"
            />
            <FilterSelect
              label="Sort By"
              value={sort}
              onChange={(value) => setSort(value as TaskSort)}
              options={Object.entries(SORT_LABELS).map(([value, label]) => ({ value, label }))}
              className="sm:w-32"
            />
            <RefreshButton loading={refreshing} onClick={refresh} />
            <AddTaskDialog scope={scope} teamMembers={teamMembers} onAdded={refresh} />
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {loading ? (
          <RowsSkeleton label="Loading tasks" />
        ) : error && tasks.length === 0 ? (
          <ErrorState compact title="Couldn't load the tasks" message={error} onRetry={refresh} />
        ) : visibleTasks.length === 0 ? (
          <EmptyState
            compact
            icon={CheckSquare}
            title={tasks.length === 0 ? emptyText : "No tasks match your search or filter."}
          />
        ) : (
          <div className="space-y-3">
            {visibleTasks.map((task) => (
              <TaskRow
                key={task.id}
                task={task}
                teamMembers={teamMembers}
                onUpdate={handleUpdate}
                onDelete={handleDelete}
              />
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
};
