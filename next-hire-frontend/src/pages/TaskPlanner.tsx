import { useState } from "react";
import { AlertCircle, Ban, CheckCircle, Circle, Clock, ListTodo, Plus, type LucideIcon } from "lucide-react";
import { PageSkeleton } from "@/components/Skeletons";
import { ALL, FilterBar } from "@/components/shared/FilterBar";
import { PageHeader } from "@/components/shared/PageHeader";
import { StatCardGrid, type StatTone } from "@/components/shared/StatCard";
import { EmptyState } from "@/components/shared/States";
import { TaskForm } from "@/components/tasks/TaskForm";
import { TaskRow } from "@/components/tasks/TaskRow";
import { NO_OPEN_WORK, OpenWorkChip } from "@/components/team/OpenWorkFilter";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useUnsavedParts } from "@/hooks/usePartForms";
import { useTaskActions } from "@/hooks/useTaskActions";
import { useTasks } from "@/hooks/useTasks";
import { useAskBeforeLeaving } from "@/hooks/useUnsavedChanges";
import { useUrlFilters } from "@/hooks/useUrlFilters";
import { formatPersonName } from "@/lib/format";
import { getStatusLabel, PRIORITY_OPTIONS, statusOptions } from "@/lib/status";
import { isOverdue } from "@/lib/tasks";
import { TASK_STATUS_OPTIONS, type TaskStatus, type TeamMember } from "@/services/recruiterService";

const formatTeamMemberName = (member?: TeamMember) => formatPersonName(member) ?? "Unassigned";

/** Not a status of its own: open tasks past their due date. */
const OVERDUE = "overdue";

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
  const { filters, setFilters, clearFilters } = useUrlFilters(DEFAULT_FILTERS);
  const { open_work_of, search, status: statusFilter, priority: priorityFilter, sort } = filters;
  const scope = { open_work_of: open_work_of || undefined };
  const { tasks, loading } = useTasks(scope);
  const actions = useTaskActions(scope);
  /** The task that is being changed, or "new". */
  const [openTask, setOpenTask] = useState<string>();
  useAskBeforeLeaving(useUnsavedParts().hasUnsavedParts);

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
          <Button onClick={() => setOpenTask("new")} disabled={openTask === "new"}>
            <Plus />
            Add Task
          </Button>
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
          {openTask === "new" && <TaskForm onSaved={actions.refreshAll} onClose={() => setOpenTask(undefined)} />}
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
            filteredTasks.map((task) =>
              task.id === openTask ? (
                <TaskForm
                  key={task.id}
                  task={task}
                  onSaved={actions.refreshAll}
                  onClose={() => setOpenTask(undefined)}
                />
              ) : (
                <TaskRow
                  key={task.id}
                  task={task}
                  withRecord
                  onSetStatus={actions.setStatus}
                  onEdit={setOpenTask}
                  onDelete={actions.remove}
                />
              ),
            )
          )}
        </CardContent>
      </Card>
    </div>
  );
};

export default TaskPlanner;
