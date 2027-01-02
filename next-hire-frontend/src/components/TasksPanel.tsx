import { useMemo, useState } from "react";
import { CheckSquare, Plus } from "lucide-react";
import { RowsSkeleton } from "@/components/Skeletons";
import { FilterSelect } from "@/components/shared/FilterBar";
import { RefreshButton } from "@/components/shared/RefreshButton";
import { SearchInput } from "@/components/shared/SearchInput";
import { EmptyState, ErrorState } from "@/components/shared/States";
import { TaskForm } from "@/components/tasks/TaskForm";
import { TaskRow } from "@/components/tasks/TaskRow";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useOpenEntry } from "@/hooks/useOpenEntry";
import { useTaskActions } from "@/hooks/useTaskActions";
import { useTasks, type TaskScope } from "@/hooks/useTasks";
import { formatPersonName } from "@/lib/format";
import { getStatusLabel } from "@/lib/status";
import { TASK_STATUS_OPTIONS, type Task, type TaskPriority } from "@/services/recruiterService";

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

interface TasksPanelProps {
  title: string;
  scope: TaskScope;
  emptyText: string;
  /** False only shows them. */
  canEdit?: boolean;
  /** What to do to add one, while the page only shows them. */
  hint?: string;
}

/** The to-do list of a job, submission or partner: add, change, filter and sort. */
export const TasksPanel = ({ title, scope, emptyText, canEdit = true, hint }: TasksPanelProps) => {
  const [openTask, setOpenTask] = useOpenEntry(canEdit);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [sort, setSort] = useState<TaskSort>("due_date");

  const { tasks, loading, refreshing, error, refresh } = useTasks(scope);
  const actions = useTaskActions(scope);
  const completedCount = tasks.filter((task) => task.status === "completed").length;

  const visibleTasks = useMemo(() => {
    const term = search.trim().toLowerCase();
    return tasks
      .filter((task) => matchesFilter(task, filter))
      .filter((task) => `${task.title} ${formatPersonName(task.assignee) ?? ""}`.toLowerCase().includes(term))
      .sort(compareTasks[sort]);
  }, [tasks, search, filter, sort]);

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
            {canEdit && (
              <Button size="sm" onClick={() => setOpenTask("new")} disabled={openTask === "new"}>
                <Plus />
                Add Task
              </Button>
            )}
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {openTask === "new" && (
          <TaskForm scope={scope} onSaved={actions.refreshAll} onClose={() => setOpenTask(undefined)} />
        )}
        {loading ? (
          <RowsSkeleton label="Loading tasks" />
        ) : error && tasks.length === 0 ? (
          <ErrorState compact title="Couldn't load the tasks" message={error} onRetry={refresh} />
        ) : visibleTasks.length === 0 ? (
          <EmptyState
            compact
            icon={CheckSquare}
            title={tasks.length === 0 ? emptyText : "No tasks match your search or filter."}
            description={tasks.length === 0 && hint}
          />
        ) : (
          <div className="space-y-3">
            {visibleTasks.map((task) =>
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
                  canEdit={canEdit}
                  onSetStatus={actions.setStatus}
                  onEdit={setOpenTask}
                  onDelete={actions.remove}
                />
              ),
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
};
