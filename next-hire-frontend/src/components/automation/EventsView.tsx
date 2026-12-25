import { Zap } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { EmptyState } from "@/components/shared/States";
import { StatusBadge, ToneBadge } from "@/components/shared/StatusBadge";
import type { DataGridColumn } from "@/components/ui/data-grid";
import { useServerTable } from "@/hooks/useServerTable";
import { automationFilter, automationUrls } from "@/lib/automations";
import { formatDateTime, formatElapsed } from "@/lib/format";
import { getStatusLabel } from "@/lib/status";
import type { HappenedEvent } from "@/services/automationActivityService";
import type { Catalogue } from "@/services/automationService";
import { AutomationChip } from "./AutomationChip";
import { ServerGrid } from "./ServerGrid";

/** Everything that happened, with what it led to. */
export const EventsView = ({ catalogue, refreshEvery }: { catalogue: Catalogue; refreshEvery: number | false }) => {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const automationId = automationFilter(params);
  const table = useServerTable<HappenedEvent>({
    endpoint: "/automation-events",
    rowsKey: "automationEvents",
    params: { automation_id: automationId },
    refreshEvery,
  });

  const columns: DataGridColumn<HappenedEvent>[] = [
    { field: "number", headerName: "No.", width: 70, filterable: false, link: ({ id }) => automationUrls.event(id) },
    { field: "event_label", serverField: "event_type", headerName: "Trigger", width: 180, whole: true },
    {
      field: "created_at",
      headerName: "Time",
      width: 170,
      filterable: false,
      whole: true,
      format: ({ created_at }) => formatDateTime(created_at),
    },
    { field: "record_label", headerName: "Record", width: 280, filterable: false },
    { field: "cause", headerName: "Triggered By", width: 150, sortable: false, filterable: false },
    {
      field: "status",
      headerName: "Status",
      width: 150,
      sortable: false,
      filterLabel: (value) => getStatusLabel("automationRun", value),
      renderCell: ({ status }) => <StatusBadge kind="automationRun" value={status} />,
    },
    { field: "outputs", headerName: "Outputs", width: 80, sortable: false, filterable: false },
    {
      field: "runs",
      headerName: "Events",
      width: 200,
      sortable: false,
      filterable: false,
      format: ({ runs }) => runs.map(({ automation }) => automation.name).join(", "),
    },
    {
      field: "source",
      headerName: "Source",
      width: 110,
      renderCell: ({ source }) => (
        <ToneBadge tone={source === "test" ? "purple" : "gray"}>
          {catalogue.choices.sources.find(({ key }) => key === source)?.label ?? source}
        </ToneBadge>
      ),
    },
    {
      field: "ms",
      headerName: "Took",
      width: 90,
      hidden: true,
      sortable: false,
      filterable: false,
      format: ({ ms }) => formatElapsed(ms),
    },
  ];

  return (
    <div className="space-y-4">
      {automationId && <AutomationChip id={automationId} onRemove={() => navigate(automationUrls.events())} />}
      <ServerGrid
        table={table}
        columns={columns}
        label="Loading activity"
        onRowClick={({ id }) => navigate(automationUrls.event(id))}
        empty={
          <EmptyState
            icon={Zap}
            title={automationId ? "It has not started yet" : "Nothing has happened yet"}
            description={
              automationId
                ? "Each time this event runs, it shows up here."
                : "Changes you make in the app, and everything other systems send, show up here."
            }
          />
        }
      />
    </div>
  );
};
