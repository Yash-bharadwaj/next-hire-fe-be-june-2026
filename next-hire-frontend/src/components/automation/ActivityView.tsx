import { CheckCircle, Hand, MinusCircle, RotateCw, TriangleAlert, Workflow } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { AllowedRowsButton } from "@/components/shared/AllowedRowsButton";
import { RemovableChip } from "@/components/shared/RemovableChip";
import { StatCardGrid, type StatCardData } from "@/components/shared/StatCard";
import { EmptyState, ErrorState } from "@/components/shared/States";
import { StatusBadge, ToneBadge } from "@/components/shared/StatusBadge";
import { TableSkeleton } from "@/components/Skeletons";
import { Card, CardContent } from "@/components/ui/card";
import { DataGrid, type DataGridColumn } from "@/components/ui/data-grid";
import { useAutomations, useRunStats } from "@/hooks/useAutomations";
import { useServerTable } from "@/hooks/useServerTable";
import { automationUrls, findEvent } from "@/lib/automations";
import { runBulk } from "@/lib/bulk";
import { formatDateTime } from "@/lib/format";
import { getStatusLabel } from "@/lib/status";
import { automationService, type AutomationRun, type Catalogue, type RunStatus } from "@/services/automationService";

const CARDS: (Omit<StatCardData, "value" | "title"> & { id: RunStatus })[] = [
  { id: "to_approve", icon: Hand, tone: "purple" },
  { id: "failed", icon: TriangleAlert, tone: "red" },
  { id: "retrying", icon: RotateCw, tone: "amber" },
  { id: "done", icon: CheckCircle, tone: "green" },
  { id: "not_met", icon: MinusCircle, tone: "gray" },
];

const canRetry = ({ is_test, status }: AutomationRun) => !is_test && (status === "failed" || status === "retrying");

/** Every time an automation ran, with what needs attention one click away. */
export const ActivityView = ({ catalogue }: { catalogue: Catalogue }) => {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const automationId = params.get("automation") ?? undefined;
  const status = params.get("status") ?? undefined;
  const { data: automations } = useAutomations();
  const { data: stats, loading: statsLoading, missing: noStats, refresh: refreshStats } = useRunStats();
  const { rows, totalItems, loading, error, refresh, isFiltered, server } = useServerTable<AutomationRun>({
    endpoint: "/automation-runs",
    rowsKey: "runs",
    params: { automation_id: automationId, status },
  });

  const handleRetry = async (runs: AutomationRun[]) => {
    const nameOf = ({ event_label, record_label }: AutomationRun) => `${event_label} (${record_label})`;
    await runBulk(runs, ({ id }) => automationService.retry(id), { noun: "run", verb: "tried again", nameOf });
    refresh();
    refreshStats();
  };

  const columns: DataGridColumn<AutomationRun>[] = [
    {
      field: "status",
      headerName: "Result",
      width: 150,
      filterLabel: (value) => getStatusLabel("automationRun", value),
      renderCell: (run) => (
        <span className="flex gap-1">
          <StatusBadge kind="automationRun" value={run.status} />
          {run.is_test && <ToneBadge tone="purple">Test</ToneBadge>}
        </span>
      ),
    },
    {
      field: "event_label",
      serverField: "event_type",
      headerName: "What happened",
      width: 200,
      filterLabel: (value) => findEvent(catalogue, value)?.label ?? "Deleted event",
      link: ({ id }) => automationUrls.run(id),
    },
    { field: "record_label", headerName: "Record", width: 240, filterable: false },
    { field: "automation", headerName: "Automation", width: 220, format: ({ automation }) => automation?.name },
    {
      field: "created_at",
      headerName: "Time",
      width: 170,
      filterable: false,
      format: ({ created_at }) => formatDateTime(created_at),
    },
  ];

  const showGrid = totalItems > 0 || loading || isFiltered;
  const chosenName = automations?.find(({ id }) => id === automationId)?.name;
  return (
    <div className="space-y-4">
      <StatCardGrid
        loading={statsLoading}
        missing={noStats}
        activeId={status}
        cards={CARDS.map((card) => ({
          ...card,
          title: getStatusLabel("automationRun", card.id),
          value: stats?.[card.id],
          onClick: () => navigate(automationUrls.activity(automationId, card.id === status ? undefined : card.id)),
        }))}
      />
      {automationId && (
        <RemovableChip
          label={`Automation: ${chosenName ?? "…"}`}
          onRemove={() => navigate(automationUrls.activity(undefined, status))}
        />
      )}
      <Card>
        <CardContent className="p-0">
          {error && !rows.length ? (
            <ErrorState message={error} onRetry={refresh} />
          ) : loading && !rows.length ? (
            <TableSkeleton label="Loading activity" />
          ) : showGrid ? (
            <DataGrid
              rows={rows}
              columns={columns}
              server={server}
              onRowClick={({ id }) => navigate(automationUrls.run(id))}
              bulkActions={(selected) => (
                <AllowedRowsButton rows={selected.filter(canRetry)} rule="automation.manageRun" onClick={handleRetry}>
                  <RotateCw />
                  Retry
                </AllowedRowsButton>
              )}
            />
          ) : (
            <EmptyState
              icon={Workflow}
              title={status || automationId ? "Nothing here" : "No automation has run yet"}
              description={
                status || automationId
                  ? "No activity matches what you chose."
                  : "Turn one on under Event Binding. What it does then shows up here."
              }
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
};
