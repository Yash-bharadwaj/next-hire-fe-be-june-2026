import { ArrowUpRight, ListTodo } from "lucide-react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { RowsSkeleton } from "@/components/Skeletons";
import { KeepHeight } from "@/components/shared/KeepHeight";
import { EmptyState, ErrorState } from "@/components/shared/States";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { useAction } from "@/hooks/useAction";
import { isAllowed } from "@/lib/access";
import { formatDue, isOverdue, taskContext } from "@/lib/tasks";
import { recruiterService, type Task } from "@/services/recruiterService";

const KEY = ["tasks", "mine"];
const SHOWN = 6;

const TaskLine = ({ task }: { task: Task }) => {
  const queryClient = useQueryClient();
  const finishing = useAction();
  const { icon: Icon, label, path } = taskContext(task);
  const isLate = isOverdue(task);

  const handleFinish = async () => {
    const isDone = await finishing.runAndConfirm(() => recruiterService.updateTask(task.id, { status: "completed" }), {
      success: "Task completed",
      failure: "Couldn't complete the task",
    });
    if (isDone) await queryClient.invalidateQueries({ queryKey: ["tasks"] });
  };

  return (
    <li className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
      <Checkbox
        className="mt-0.5"
        aria-label={`Complete ${task.title}`}
        checked={finishing.busy}
        disabled={finishing.busy || !isAllowed(task, "task.manage")}
        onCheckedChange={() => void handleFinish()}
      />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-foreground [overflow-wrap:anywhere]">{task.title}</p>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
          {task.due_date && (
            <span className={isLate ? "font-medium text-red-700" : undefined}>
              {isLate ? "Overdue: " : "Due: "}
              {formatDue(task)}
            </span>
          )}
          {path && (
            <Link to={path} className="inline-flex min-w-0 items-center gap-1 text-blue-700 hover:underline">
              <Icon className="size-4 shrink-0" />
              <span className="truncate">{label}</span>
            </Link>
          )}
        </div>
      </div>
      <StatusBadge kind="priority" value={task.priority} />
    </li>
  );
};

/** What the person has to do next, with the interviews they planned. */
export const MyTasks = () => {
  const { data, isError, refetch } = useQuery({
    queryKey: KEY,
    queryFn: async () => (await recruiterService.getTasks({ assigned_to_me: true, open: true, limit: SHOWN })).data,
  });
  const tasks = data?.tasks ?? [];
  const total = data?.pagination.totalItems ?? 0;
  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <CardTitle>My Tasks</CardTitle>
        <Button variant="ghost" size="sm" asChild>
          <Link to="/dashboard/calendar">
            {total > SHOWN ? `View All ${total}` : "View All"}
            <ArrowUpRight />
          </Link>
        </Button>
      </CardHeader>
      <CardContent>
        <KeepHeight id="home-my-tasks" loading={!data && !isError}>
          {isError ? (
            <ErrorState compact title="Couldn't load your tasks" onRetry={() => void refetch()} />
          ) : !data ? (
            <RowsSkeleton label="Loading your tasks" />
          ) : tasks.length === 0 ? (
            <EmptyState compact icon={ListTodo} title="Nothing to do right now" />
          ) : (
            <ul className="divide-y divide-border">
              {tasks.map((task) => (
                <TaskLine key={task.id} task={task} />
              ))}
            </ul>
          )}
        </KeepHeight>
      </CardContent>
    </Card>
  );
};
