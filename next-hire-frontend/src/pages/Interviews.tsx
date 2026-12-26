import { RefreshButton } from "@/components/shared/RefreshButton";
import { ScheduleInterviewDialog, UpdateInterviewStatusDialog } from "@/components/interview/InterviewDialogs";
import { InterviewsByJob } from "@/components/interview/InterviewsByJob";
import { getCandidateName } from "@/components/interview/interviewView";
import type { Interview } from "@/services/interviewService";
import { getErrorMessage } from "@/lib/errors";
import { ExportMenu } from "@/components/shared/ExportMenu";
import { FilterBar, ALL } from "@/components/shared/FilterBar";
import { useUrlFilters } from "@/hooks/useUrlFilters";
import { StatCardGrid } from "@/components/shared/StatCard";
import { getStatusLabel, statusOptions } from "@/lib/status";
import { NO_OPEN_WORK, OpenWorkChip } from "@/components/team/OpenWorkFilter";
import { PageHeader } from "@/components/shared/PageHeader";
import { ActionsMenuTrigger } from "@/components/ActionsMenuTrigger";
import { useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { startOfToday, formatFullName } from "@/lib/format";
import { Plus, Users, Briefcase, Clock, CheckCircle, RefreshCw, Bell, CalendarCheck } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { useConfirm } from "@/hooks/use-confirm";
import { useServerTable } from "@/hooks/useServerTable";
import { ListPagination } from "@/components/ui/list-pagination";
import { runBulk } from "@/lib/bulk";
import { useInterviewStats } from "@/hooks/useInterviews";
import { interviewService } from "@/services/interviewService";
import { useAccess } from "@/hooks/useAccess";
import { type CsvColumn } from "@/utils/csv";
import { EmptyState, ErrorState } from "@/components/shared/States";
import { TableSkeleton } from "@/components/Skeletons";
import { TasksPanel } from "@/components/TasksPanel";

const DEFAULT_FILTERS = { search: "", status: ALL, type: ALL, when: ALL, ...NO_OPEN_WORK };

const DAY_MS = 24 * 60 * 60 * 1000;
const WHEN_OPTIONS = [
  { value: "today", label: "Today" },
  { value: "week", label: "Next 7 Days" },
  { value: "past", label: "Past" },
];

/** The period to ask the server for, in whole days so that it stays the same while the page is open. */
const getPeriod = (when: string) => {
  const today = startOfToday();
  const daysFromToday = (days: number) => new Date(today.getTime() + days * DAY_MS - 1).toISOString();
  if (when === "today") return { date_from: today.toISOString(), date_to: daysFromToday(1) };
  if (when === "week") return { date_from: today.toISOString(), date_to: daysFromToday(7) };
  if (when === "past") return { date_to: daysFromToday(0) };
  return {};
};

const Interviews = () => {
  const navigate = useNavigate();
  const confirm = useConfirm();
  const { may } = useAccess();
  const [activeTab, setActiveTab] = useState("interviews");

  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [scheduling, setScheduling] = useState(false);

  const { filters, setFilters, clearFilters, isFiltered } = useUrlFilters(DEFAULT_FILTERS);
  const canSchedule = may("interview.schedule");

  const {
    rows: interviews,
    totalItems,
    extra,
    loading,
    error,
    refresh: refreshList,
    fetchAll,
    server,
  } = useServerTable<Interview, { statusCountsByJob: Record<string, Record<string, number>> }>({
    endpoint: "/interviews",
    rowsKey: "interviews",
    params: {
      search: filters.search || undefined,
      status: filters.status === ALL ? undefined : filters.status,
      interview_type: filters.type === ALL ? undefined : filters.type,
      ...getPeriod(filters.when),
      open_work_of: filters.open_work_of || undefined,
    },
  });
  const { query, setQuery } = server;
  const { stats, loading: statsLoading, missing: noStats, refresh: refreshStats } = useInterviewStats();
  const refresh = () => {
    refreshList();
    refreshStats();
  };

  const exportColumns: CsvColumn<Interview>[] = [
    { header: "Interview ID", accessor: (i) => i.id },
    { header: "Candidate", accessor: (i) => getCandidateName(i) },
    { header: "Job", accessor: (i) => i.submission?.job?.title || "" },
    { header: "Type", accessor: (i) => getStatusLabel("interviewType", i.interview_type) },
    { header: "Status", accessor: (i) => getStatusLabel("interview", i.status) },
    { header: "Scheduled At", accessor: (i) => i.scheduled_at },
    { header: "Meeting Link", accessor: (i) => i.meeting_link || "" },
  ];

  const exportOptions = {
    fetchRows: fetchAll,
    columns: exportColumns,
    fileName: "interviews",
    name: "Interviews",
  };

  // Bulk-send a reminder email to every upcoming scheduled interview
  const [sendingReminders, setSendingReminders] = useState(false);
  const handleBulkSendReminders = async () => {
    setSendingReminders(true);
    try {
      const upcoming = (await fetchAll()).filter(
        (interview) => interview.status === "scheduled" && new Date(interview.scheduled_at) > new Date(),
      );
      if (!upcoming.length) {
        toast.success("No reminders to send", {
          description: "There are no upcoming scheduled interviews.",
        });
        return;
      }
      const confirmed = await confirm({
        title: `Email ${upcoming.length} reminder${upcoming.length === 1 ? "" : "s"}?`,
        description: "Each candidate with an upcoming interview in this list gets an email.",
        confirmText: "Send",
      });
      if (!confirmed) return;
      await runBulk(upcoming, (interview) => interviewService.sendReminder(interview.id), {
        noun: "reminder",
        nameOf: ({ submission }) => formatFullName(submission?.candidate) || "A candidate",
        verb: "sent",
      });
    } catch (err) {
      toast.error("Reminders not sent", { description: getErrorMessage(err, "Try again in a moment.") });
    } finally {
      setSendingReminders(false);
    }
  };

  const activeInterviewCardId =
    filters.status === "scheduled"
      ? "scheduled"
      : filters.status === "completed"
        ? "completed"
        : filters.open_work_of
          ? undefined
          : "all";

  const navigationCards = [
    {
      id: "all",
      title: "Total Interviews",
      value: (stats?.totalInterviews ?? 0).toString(),
      icon: CalendarCheck,
      tone: "blue" as const,
      onClick: clearFilters,
    },
    {
      id: "jobs",
      title: "Active Jobs",
      value: (stats?.jobCount ?? 0).toString(),
      icon: Briefcase,
      tone: "green" as const,
      onClick: clearFilters,
    },
    {
      id: "scheduled",
      title: "Scheduled",
      value: (stats?.byStatus.scheduled ?? 0).toString(),
      icon: Clock,
      tone: "amber" as const,
      onClick: () => setFilters({ status: "scheduled" }),
    },
    {
      id: "completed",
      title: "Completed",
      value: (stats?.byStatus.completed ?? 0).toString(),
      icon: CheckCircle,
      tone: "purple" as const,
      onClick: () => setFilters({ status: "completed" }),
    },
  ];

  return (
    <div className="space-y-4">
      {/* Header */}
      <PageHeader
        title="Interviews"
        badges={<OpenWorkChip personId={filters.open_work_of} onRemove={() => setFilters(NO_OPEN_WORK)} />}
        actions={
          <>
            <RefreshButton onClick={refresh} loading={loading} />
            {canSchedule && <ExportMenu {...exportOptions} />}
            {canSchedule && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <ActionsMenuTrigger />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onClick={() => navigate("/dashboard/submissions")}>
                    <Plus />
                    Schedule Interview
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={handleBulkSendReminders} disabled={sendingReminders}>
                    <Bell />
                    Send Reminders
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => setUpdatingStatus(true)}>
                    <RefreshCw />
                    Update Status
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            {canSchedule && (
              <Button onClick={() => setScheduling(true)}>
                <Plus />
                Schedule Interview
              </Button>
            )}
          </>
        }
      />

      {/* Navigation Cards */}
      <StatCardGrid loading={statsLoading} missing={noStats} cards={navigationCards} activeId={activeInterviewCardId} />

      {/* Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab}>
        {canSchedule && (
          <TabsList>
            <TabsTrigger value="interviews">Interviews</TabsTrigger>
            <TabsTrigger value="todos">Tasks</TabsTrigger>
          </TabsList>
        )}

        {/* Interviews Tab */}
        <TabsContent value="interviews" className="space-y-4">
          <FilterBar
            search={{
              value: filters.search,
              onChange: (search) => setFilters({ search }),
              placeholder: "Search interviews...",
            }}
            filters={[
              {
                label: "Status",
                allLabel: "All Statuses",
                value: filters.status,
                onChange: (status) => setFilters({ status }),
                options: statusOptions("interview"),
              },
              {
                label: "When",
                allLabel: "Any Time",
                value: filters.when,
                onChange: (when) => setFilters({ when }),
                options: WHEN_OPTIONS,
              },
              {
                label: "Type",
                allLabel: "All Types",
                value: filters.type,
                onChange: (type) => setFilters({ type }),
                options: statusOptions("interviewType"),
              },
            ]}
            onClear={clearFilters}
          />

          {interviews.length === 0 ? (
            <Card>
              {loading ? (
                <TableSkeleton label="Loading interviews" />
              ) : error ? (
                <ErrorState message={error} onRetry={refresh} />
              ) : (
                <EmptyState
                  icon={Users}
                  title="No interviews found"
                  description={
                    isFiltered ? "No interviews match your current filters." : "No interviews have been scheduled yet."
                  }
                  action={
                    isFiltered && (
                      <Button onClick={clearFilters} variant="outline">
                        Clear Filters
                      </Button>
                    )
                  }
                />
              )}
            </Card>
          ) : (
            <>
              <InterviewsByJob
                interviews={interviews}
                statusCountsByJob={extra.statusCountsByJob}
                onChanged={refresh}
              />
              <ListPagination
                page={query.page}
                pageSize={query.pageSize}
                totalItems={totalItems}
                onPageChange={(page) => setQuery({ page })}
                onPageSizeChange={(pageSize) => setQuery({ pageSize })}
              />
            </>
          )}
        </TabsContent>

        {/* Tasks Tab */}
        <TabsContent value="todos" className="space-y-6">
          <TasksPanel title="Todo List" scope={{}} emptyText="No todos yet." />
        </TabsContent>
      </Tabs>

      {scheduling && (
        <ScheduleInterviewDialog
          onClose={() => setScheduling(false)}
          onDone={() => {
            setScheduling(false);
            refresh();
          }}
        />
      )}
      {updatingStatus && (
        <UpdateInterviewStatusDialog
          interviews={interviews}
          onClose={() => setUpdatingStatus(false)}
          onDone={() => {
            setUpdatingStatus(false);
            refresh();
          }}
        />
      )}
    </div>
  );
};

export default Interviews;
