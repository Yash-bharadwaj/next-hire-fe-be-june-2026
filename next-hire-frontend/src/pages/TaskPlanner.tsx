import { getErrorMessage } from "@/lib/errors";
import { useTasks } from "@/hooks/useTasks";
import { useConfirm } from "@/hooks/use-confirm";
import { Field } from "@/components/shared/Field";
import { DatePicker } from "@/components/shared/DatePicker";
import { IconButton } from "@/components/shared/IconButton";
import { StatCardGrid, StatTone } from "@/components/shared/StatCard";
import { FilterBar, ALL } from "@/components/shared/FilterBar";
import { useUrlFilters } from "@/hooks/useUrlFilters";
import { NO_OPEN_WORK, OpenWorkChip } from "@/components/team/OpenWorkFilter";
import { PageHeader } from "@/components/shared/PageHeader";
import { getStatusLabel, statusOptions, PRIORITY_OPTIONS } from "@/lib/status";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar as CalendarComponent } from "@/components/ui/calendar";
import { toast } from "sonner";
import {
  recruiterService,
  Task,
  TaskPriority,
  TaskStatus,
  TeamMember,
  TASK_STATUS_OPTIONS,
} from "@/services/recruiterService";
import { EmptyState } from "@/components/shared/States";
import {
  Plus,
  Calendar as CalendarIcon,
  UserPlus,
  Trash2,
  ListTodo,
  Briefcase,
  AlertCircle,
  FileText,
  Building2,
  Ban,
  CheckCircle,
  Circle,
  Clock,
  LucideIcon,
} from "lucide-react";
import { useTeamMembers } from "@/hooks/useTeamMembers";
import { formatDay, formatPersonName, parseDay, startOfToday, toDayValue } from "@/lib/format";
import { PageSkeleton } from "@/components/Skeletons";

const formatTeamMemberName = (member?: TeamMember) => formatPersonName(member) ?? "Unassigned";

// Where a task came from - every task is either tied to a job, a submission
// (interview/placement ToDo tabs both create submission-scoped tasks), a
// business partner, or nothing ("General", created from this page).
const taskContext = (task: Task): { label: string; icon: typeof Briefcase; path?: string } => {
  if (task.job) return { label: task.job.title, icon: Briefcase, path: `/dashboard/jobs/${task.job_id}` };
  if (task.submission_id)
    return { label: "Submission", icon: FileText, path: `/dashboard/submissions/${task.submission_id}` };
  if (task.businessPartner)
    return {
      label: task.businessPartner.name,
      icon: Building2,
      path: `/dashboard/business-partners/${task.business_partner_id}`,
    };
  return { label: "General", icon: ListTodo };
};

/** Not a status of its own: open tasks past their due date. */
const OVERDUE = "overdue";

const isOverdue = ({ status, due_date }: Task) => {
  const due = parseDay(due_date);
  return ["not_started", "in_progress"].includes(status) && !!due && due < startOfToday();
};

const DEFAULT_FILTERS = { search: "", status: ALL, priority: ALL, sort: "dueDate", ...NO_OPEN_WORK };

const SORT_OPTIONS = [
  { value: "dueDate", label: "Sort by Due Date" },
  { value: "priority", label: "Sort by Priority" },
  { value: "assignee", label: "Sort by Assignee" },
];

const STATUS_CARDS: Record<TaskStatus, { icon: LucideIcon; tone: StatTone }> = {
  not_started: { icon: Circle, tone: "gray" },
  in_progress: { icon: Clock, tone: "amber" },
  completed: { icon: CheckCircle, tone: "green" },
  not_applicable: { icon: Ban, tone: "gray" },
};

const TaskPlanner = () => {
  const confirm = useConfirm();
  const navigate = useNavigate();

  const { filters, setFilters, clearFilters } = useUrlFilters(DEFAULT_FILTERS);
  const { open_work_of } = filters;
  const { tasks, loading, refresh: fetchTasks } = useTasks({ open_work_of: open_work_of || undefined });
  const teamOptions = useTeamMembers();

  const { search, status: statusFilter, priority: priorityFilter, sort } = filters;

  const [showAddTask, setShowAddTask] = useState(false);
  const [newTaskTitle, setNewTaskTitle] = useState("");
  const [newTaskPriority, setNewTaskPriority] = useState<TaskPriority>("medium");
  const [newTaskDueDate, setNewTaskDueDate] = useState("");
  const [newTaskPlannedCompletionDate, setNewTaskPlannedCompletionDate] = useState("");
  const [newTaskComments, setNewTaskComments] = useState("");
  const [newTaskAssignee, setNewTaskAssignee] = useState("");
  const [savingTask, setSavingTask] = useState(false);

  const [rescheduleData, setRescheduleData] = useState<{ taskId: string | null; newDate?: Date }>({ taskId: null });
  const [reassignData, setReassignData] = useState<{ taskId: string | null; newAssignee: string }>({
    taskId: null,
    newAssignee: "",
  });

  const handleAddTask = async () => {
    if (!newTaskTitle.trim()) return;
    setSavingTask(true);
    try {
      await recruiterService.createTask({
        title: newTaskTitle.trim(),
        priority: newTaskPriority,
        due_date: newTaskDueDate || undefined,
        planned_completion_date: newTaskPlannedCompletionDate || undefined,
        description: newTaskComments || undefined,
        assigned_to: newTaskAssignee || undefined,
      });
      toast.success("Task added");
      setNewTaskTitle("");
      setNewTaskPriority("medium");
      setNewTaskDueDate("");
      setNewTaskPlannedCompletionDate("");
      setNewTaskComments("");
      setNewTaskAssignee("");
      setShowAddTask(false);
      fetchTasks();
    } catch (err) {
      toast.error(getErrorMessage(err, "Couldn't add task"));
    } finally {
      setSavingTask(false);
    }
  };

  const handleSetStatus = async (task: Task, status: TaskStatus) => {
    try {
      await recruiterService.updateTask(task.id, { status });
      fetchTasks();
    } catch (err) {
      toast.error(getErrorMessage(err, "Couldn't update task"));
    }
  };

  const handleToggleComplete = (task: Task) =>
    handleSetStatus(task, task.status === "completed" ? "not_started" : "completed");

  const handleDelete = async (taskId: string) => {
    if (
      !(await confirm({
        title: "Delete this task?",
        description: "This can't be undone.",
        confirmText: "Delete",
        variant: "destructive",
      }))
    )
      return;
    try {
      await recruiterService.deleteTask(taskId);
      fetchTasks();
      toast.success("Task deleted");
    } catch (err) {
      toast.error(getErrorMessage(err, "Couldn't delete task"));
    }
  };

  const handleReassign = async () => {
    if (!reassignData.taskId || !reassignData.newAssignee) return;
    try {
      await recruiterService.updateTask(reassignData.taskId, { assigned_to: reassignData.newAssignee });
      toast.success("Task reassigned");
      setReassignData({ taskId: null, newAssignee: "" });
      fetchTasks();
    } catch (err) {
      toast.error(getErrorMessage(err, "Couldn't reassign task"));
    }
  };

  const filteredTasks = tasks
    .filter((task) => {
      const matchesStatus =
        statusFilter === ALL || (statusFilter === OVERDUE ? isOverdue(task) : task.status === statusFilter);
      const matchesPriority = priorityFilter === "all" || task.priority === priorityFilter;
      const q = search.toLowerCase();
      const matchesSearch =
        !q || task.title.toLowerCase().includes(q) || formatTeamMemberName(task.assignee).toLowerCase().includes(q);
      return matchesStatus && matchesPriority && matchesSearch;
    })
    .sort((a, b) => {
      // What is done needs nobody's attention any more.
      const isDone = Number(a.status === "completed") - Number(b.status === "completed");
      if (isDone) return isDone;
      switch (sort) {
        case "priority": {
          const order = { high: 3, medium: 2, low: 1 };
          return order[b.priority] - order[a.priority];
        }
        case "assignee":
          return formatTeamMemberName(a.assignee).localeCompare(formatTeamMemberName(b.assignee));
        default:
          return (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999");
      }
    });

  const statusCounts = TASK_STATUS_OPTIONS.reduce(
    (acc, status) => ({ ...acc, [status]: tasks.filter((t) => t.status === status).length }),
    {} as Record<TaskStatus, number>,
  );

  if (loading) {
    return <PageSkeleton label="Loading tasks" />;
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Task Planner"
        badges={<OpenWorkChip personId={open_work_of} onRemove={() => setFilters(NO_OPEN_WORK)} />}
        description="Tasks from jobs, submissions and business partners, and your own, in one place"
        actions={
          <Dialog open={showAddTask} onOpenChange={setShowAddTask}>
            <DialogTrigger asChild>
              <Button>
                <Plus />
                Add Task
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Add Task</DialogTitle>
                <DialogDescription>Give it a title, a person and a day.</DialogDescription>
              </DialogHeader>
              <div className="space-y-3">
                <Field label="Title" required>
                  <Input value={newTaskTitle} onChange={(e) => setNewTaskTitle(e.target.value)} />
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Due Date">
                    <DatePicker value={newTaskDueDate} onChange={setNewTaskDueDate} />
                  </Field>
                  <Field label="Planned Completion Date">
                    <DatePicker value={newTaskPlannedCompletionDate} onChange={setNewTaskPlannedCompletionDate} />
                  </Field>
                </div>
                <Field label="Priority">
                  <Select value={newTaskPriority} onValueChange={(v) => setNewTaskPriority(v as TaskPriority)}>
                    <SelectTrigger>
                      <SelectValue placeholder="Priority" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="low">Low</SelectItem>
                      <SelectItem value="medium">Medium</SelectItem>
                      <SelectItem value="high">High</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
                <Field label="Assign To">
                  <Select value={newTaskAssignee} onValueChange={setNewTaskAssignee}>
                    <SelectTrigger>
                      <SelectValue placeholder="Nobody yet" />
                    </SelectTrigger>
                    <SelectContent>
                      {teamOptions.map((member) => (
                        <SelectItem key={member.id} value={member.id}>
                          {formatTeamMemberName(member)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <Field label="Comments">
                  <Textarea value={newTaskComments} onChange={(e) => setNewTaskComments(e.target.value)} rows={2} />
                </Field>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setShowAddTask(false)}>
                  Cancel
                </Button>
                <Button onClick={handleAddTask} disabled={!newTaskTitle.trim()} loading={savingTask}>
                  Add Task
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        }
      />

      <StatCardGrid
        activeId={statusFilter}
        cards={[
          { id: ALL, title: "Total", value: tasks.length, icon: ListTodo, tone: "blue" as const },
          ...TASK_STATUS_OPTIONS.map((status) => ({
            id: status as string,
            title: getStatusLabel("task", status),
            value: statusCounts[status],
            ...STATUS_CARDS[status],
          })),
          {
            id: OVERDUE,
            title: "Overdue",
            value: tasks.filter(isOverdue).length,
            icon: AlertCircle,
            tone: "red" as const,
          },
        ].map((card) => ({ ...card, onClick: () => setFilters({ status: card.id }) }))}
      />

      <FilterBar
        search={{
          value: search,
          onChange: (value) => setFilters({ search: value }),
          placeholder: "Search tasks...",
        }}
        filters={[
          {
            label: "Status",
            allLabel: "All Statuses",
            value: statusFilter,
            onChange: (status) => setFilters({ status }),
            options: [...statusOptions("task"), { value: OVERDUE, label: "Overdue" }],
          },
          {
            label: "Priority",
            allLabel: "All Priorities",
            value: priorityFilter,
            onChange: (priority) => setFilters({ priority }),
            options: PRIORITY_OPTIONS,
          },
          {
            label: "Sort By",
            value: sort,
            onChange: (value) => setFilters({ sort: value }),
            options: SORT_OPTIONS,
          },
        ]}
        onClear={clearFilters}
      />

      <Card>
        <CardContent className="space-y-3 pt-6">
          {filteredTasks.length === 0 ? (
            <EmptyState
              icon={ListTodo}
              title={tasks.length === 0 && !open_work_of ? "No tasks yet" : "No tasks match your filters"}
              description={
                tasks.length === 0 && !open_work_of
                  ? "Tasks created here or from the Tasks tab of a job, submission or business partner show up here."
                  : "Try adjusting your search or filters."
              }
            />
          ) : (
            filteredTasks.map((task) => {
              const context = taskContext(task);
              const ContextIcon = context.icon;
              return (
                <div key={task.id} className="border border-border rounded-lg p-4 hover:shadow-sm transition-shadow">
                  <div className="flex items-start justify-between gap-3 flex-wrap">
                    <div className="flex items-start gap-3 flex-1 min-w-0">
                      <Checkbox
                        aria-label={`Mark "${task.title}" as completed`}
                        checked={task.status === "completed"}
                        onCheckedChange={() => handleToggleComplete(task)}
                        className="mt-1"
                      />
                      <div className="min-w-0">
                        <h3
                          className={`font-semibold truncate ${
                            task.status === "completed" ? "line-through text-muted-foreground" : "text-foreground"
                          }`}
                        >
                          {task.title}
                        </h3>
                        <div className="flex items-center gap-3 text-sm text-muted-foreground flex-wrap mt-1">
                          <span>Due: {formatDay(task.due_date)}</span>
                          {task.planned_completion_date && (
                            <span>Planned: {formatDay(task.planned_completion_date)}</span>
                          )}
                          <span>Assigned to: {formatTeamMemberName(task.assignee)}</span>
                          <button
                            onClick={() => context.path && navigate(context.path)}
                            disabled={!context.path}
                            className={`flex items-center gap-1 ${context.path ? "text-blue-600 hover:underline" : "text-muted-foreground/70"}`}
                          >
                            <ContextIcon className="size-4" />
                            {context.label}
                          </button>
                        </div>
                        {task.description && (
                          <p className="text-sm text-muted-foreground mt-1 whitespace-pre-wrap">{task.description}</p>
                        )}
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-2 max-sm:shrink">
                      <StatusBadge kind="priority" value={task.priority} />
                      <Select value={task.status} onValueChange={(v) => handleSetStatus(task, v as TaskStatus)}>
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

                      <Popover>
                        <PopoverTrigger asChild>
                          <IconButton
                            label="Move to Another Day"
                            icon={CalendarIcon}
                            variant="outline"
                            size="icon"
                            onClick={() => setRescheduleData({ taskId: task.id, newDate: undefined })}
                          />
                        </PopoverTrigger>
                        <PopoverContent aria-label="Choose a date" className="w-auto p-0">
                          <CalendarComponent
                            mode="single"
                            selected={rescheduleData.taskId === task.id ? rescheduleData.newDate : undefined}
                            onSelect={(date) => {
                              setRescheduleData({ taskId: task.id, newDate: date });
                              if (date) {
                                recruiterService
                                  .updateTask(task.id, { due_date: toDayValue(date) })
                                  .then(() => {
                                    toast.success("Task rescheduled");
                                    fetchTasks();
                                  })
                                  .catch((err) => toast.error(getErrorMessage(err, "Couldn't reschedule task")));
                              }
                            }}
                            initialFocus
                          />
                        </PopoverContent>
                      </Popover>

                      <Dialog
                        open={reassignData.taskId === task.id}
                        onOpenChange={(open) =>
                          setReassignData(
                            open ? { taskId: task.id, newAssignee: "" } : { taskId: null, newAssignee: "" },
                          )
                        }
                      >
                        <DialogTrigger asChild>
                          <IconButton label="Give to Someone Else" icon={UserPlus} variant="outline" size="icon" />
                        </DialogTrigger>
                        <DialogContent>
                          <DialogHeader>
                            <DialogTitle>Reassign Task</DialogTitle>
                            <DialogDescription>{task.title}</DialogDescription>
                          </DialogHeader>
                          <div className="space-y-4">
                            <Field label="Recruiter">
                              <Select
                                value={reassignData.newAssignee}
                                onValueChange={(value) => setReassignData({ taskId: task.id, newAssignee: value })}
                              >
                                <SelectTrigger>
                                  <SelectValue placeholder="Select new assignee..." />
                                </SelectTrigger>
                                <SelectContent>
                                  {teamOptions.map((member) => (
                                    <SelectItem key={member.id} value={member.id}>
                                      {formatTeamMemberName(member)}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </Field>
                            <DialogFooter>
                              <Button onClick={handleReassign} disabled={!reassignData.newAssignee}>
                                Reassign
                              </Button>
                            </DialogFooter>
                          </div>
                        </DialogContent>
                      </Dialog>

                      <IconButton
                        label="Delete"
                        icon={Trash2}
                        danger
                        variant="outline"
                        onClick={() => handleDelete(task.id)}
                      />
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </CardContent>
      </Card>
    </div>
  );
};

export default TaskPlanner;
