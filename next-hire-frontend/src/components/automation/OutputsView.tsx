import { useState } from "react";
import { CheckCircle, FileOutput, Hand, MinusCircle, Printer, RotateCw, TriangleAlert } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { AllowedRowsButton } from "@/components/shared/AllowedRowsButton";
import { ExportMenu } from "@/components/shared/ExportMenu";
import { IconButton } from "@/components/shared/IconButton";
import { StatCardGrid, type StatCardData } from "@/components/shared/StatCard";
import { EmptyState } from "@/components/shared/States";
import { StatusBadge, ToneBadge } from "@/components/shared/StatusBadge";
import type { DataGridColumn } from "@/components/ui/data-grid";
import { useOutputStats } from "@/hooks/useAutomations";
import { useServerTable } from "@/hooks/useServerTable";
import { isAllowed } from "@/lib/access";
import { automationUrls } from "@/lib/automations";
import { runBulk } from "@/lib/bulk";
import { getErrorMessage } from "@/lib/errors";
import { formatDateTime, formatElapsed } from "@/lib/format";
import { printPage } from "@/lib/pages";
import { getStatusLabel } from "@/lib/status";
import { outputService, type OutputRow, type OutputStats } from "@/services/automationActivityService";
import type { CsvColumn } from "@/utils/csv";
import { AutomationChip } from "./AutomationChip";
import { canRetry } from "./outputActions";
import { ServerGrid } from "./ServerGrid";

const CARDS: (Omit<StatCardData, "value" | "title"> & { id: keyof OutputStats })[] = [
  { id: "to_approve", icon: Hand, tone: "purple" },
  { id: "failed", icon: TriangleAlert, tone: "red" },
  { id: "retrying", icon: RotateCw, tone: "amber" },
  { id: "done", icon: CheckCircle, tone: "green" },
  { id: "skipped", icon: MinusCircle, tone: "gray" },
];

const EXPORTED: CsvColumn<OutputRow>[] = [
  { header: "Output", accessor: ({ number }) => number },
  { header: "Event", accessor: ({ run }) => run.event?.number },
  { header: "Format", accessor: ({ format }) => format },
  { header: "Template", accessor: ({ template }) => template },
  { header: "Receiver", accessor: ({ receiver }) => receiver },
  { header: "Record", accessor: ({ run }) => run.record_label },
  { header: "Automation", accessor: ({ run }) => run.automation.name },
  { header: "Status", accessor: ({ status }) => getStatusLabel("automationRun", status) },
  { header: "Problem", accessor: ({ problem }) => problem?.title },
  { header: "Test", accessor: ({ run }) => (run.is_test ? "Yes" : "No") },
  { header: "Retries", accessor: ({ retries }) => retries },
  { header: "Created", accessor: ({ created_at }) => formatDateTime(created_at) },
  { header: "Finished", accessor: ({ finished_at }) => finished_at && formatDateTime(finished_at) },
];

const outputName = ({ number }: OutputRow) => `Output ${number}`;

const PrintButton = ({ output }: { output: OutputRow }) => {
  const [busy, setBusy] = useState(false);
  const handlePrint = async () => {
    setBusy(true);
    try {
      const page = await outputService.getFile(output.id, "document", "html");
      await printPage(outputName(output), await page.text());
    } catch (error) {
      toast.error(getErrorMessage(error, "Couldn't print it"));
    } finally {
      setBusy(false);
    }
  };
  return <IconButton label="Print" icon={Printer} loading={busy} onClick={handlePrint} />;
};

/** Everything that automations sent or made, each on its own, with what needs attention one click away. */
export const OutputsView = ({ refreshEvery }: { refreshEvery: number | false }) => {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const automation = params.get("automation") ?? undefined;
  const status = params.get("status") ?? undefined;
  const { data: stats, loading: statsLoading, missing: noStats, refresh: refreshStats } = useOutputStats(refreshEvery);
  const table = useServerTable<OutputRow>({
    endpoint: "/automation-outputs",
    rowsKey: "outputs",
    params: { automation_id: automation, status },
    refreshEvery,
  });

  const handleRetry = async (outputs: OutputRow[]) => {
    await runBulk(outputs, ({ id }) => outputService.retry(id), {
      noun: "output",
      verb: "tried again",
      nameOf: outputName,
    });
    table.refresh();
    refreshStats();
  };

  const columns: DataGridColumn<OutputRow>[] = [
    {
      field: "number",
      headerName: "Output",
      width: 90,
      filterable: false,
      link: ({ id }) => automationUrls.output(id),
    },
    {
      field: "event",
      serverField: "event_number",
      headerName: "Event",
      width: 80,
      filterable: false,
      format: ({ run }) => run.event?.number,
      link: ({ run }) => (run.event ? automationUrls.event(run.event.id) : automationUrls.run(run.id)),
    },
    {
      field: "status",
      headerName: "Status",
      width: 170,
      filterLabel: (value) => getStatusLabel("automationRun", value),
      renderCell: ({ status: how, run }) => (
        <span className="flex gap-1">
          <StatusBadge kind="automationRun" value={how} />
          {run.is_test && <ToneBadge tone="purple">Test</ToneBadge>}
        </span>
      ),
    },
    { field: "format", serverField: "kind", headerName: "Format", width: 120 },
    { field: "template", headerName: "Template", width: 160 },
    { field: "receiver", headerName: "Receiver", width: 170 },
    {
      field: "record_label",
      headerName: "Record",
      width: 200,
      filterable: false,
      format: ({ run }) => run.record_label,
    },
    { field: "automation", headerName: "Automation", width: 200, format: ({ run }) => run.automation.name },
    { field: "retries", headerName: "Retries", width: 80, sortable: false, filterable: false },
    {
      field: "ms",
      headerName: "Took",
      width: 80,
      sortable: false,
      filterable: false,
      format: ({ ms }) => formatElapsed(ms),
    },
    {
      field: "created_at",
      headerName: "Time",
      width: 170,
      filterable: false,
      format: ({ created_at }) => formatDateTime(created_at),
    },
    {
      field: "actions",
      headerName: "Actions",
      width: 100,
      sortable: false,
      filterable: false,
      sticky: "right",
      renderCell: (output) => (
        <div className="flex gap-1">
          {output.kind === "document" && output.status === "done" && <PrintButton output={output} />}
          {canRetry(output) && isAllowed(output, "automation.manageOutput") && (
            <IconButton label="Retry" icon={RotateCw} onClick={() => handleRetry([output])} />
          )}
        </div>
      ),
    },
  ];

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
          onClick: () =>
            navigate(automationUrls.outputs({ automation, status: card.id === status ? undefined : card.id })),
        }))}
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        {automation && <AutomationChip id={automation} onRemove={() => navigate(automationUrls.outputs({ status }))} />}
        <div className="ml-auto">
          <ExportMenu name="Outputs" fileName="outputs" columns={EXPORTED} fetchRows={table.fetchAll} />
        </div>
      </div>
      <ServerGrid
        table={table}
        columns={columns}
        label="Loading outputs"
        onRowClick={({ id }) => navigate(automationUrls.output(id))}
        bulkActions={(selected) => (
          <AllowedRowsButton rows={selected.filter(canRetry)} rule="automation.manageOutput" onClick={handleRetry}>
            <RotateCw />
            Retry
          </AllowedRowsButton>
        )}
        empty={
          <EmptyState
            icon={FileOutput}
            title={status || automation ? "Nothing here" : "No automation has done anything yet"}
            description={
              status || automation
                ? "No output matches what you chose."
                : "Turn one on under Event Binding. What it sends or makes then shows up here."
            }
          />
        }
      />
    </div>
  );
};
