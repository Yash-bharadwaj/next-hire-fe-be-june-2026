import { CalendarClock, Play, X } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { AllowedRowsButton } from "@/components/shared/AllowedRowsButton";
import { IconButton } from "@/components/shared/IconButton";
import { EmptyState } from "@/components/shared/States";
import type { DataGridColumn } from "@/components/ui/data-grid";
import { useConfirm } from "@/hooks/use-confirm";
import { useServerTable } from "@/hooks/useServerTable";
import { isAllowed } from "@/lib/access";
import { automationUrls, waitText } from "@/lib/automations";
import { runBulk } from "@/lib/bulk";
import { formatDateTime } from "@/lib/format";
import { outputService, type OutputRow } from "@/services/automationActivityService";
import { canRunNow } from "./outputActions";
import { ServerGrid } from "./ServerGrid";

/** Why an output isn't done yet. */
const reasonOf = ({ problem, next_attempt_at, action }: OutputRow): string => {
  if (!next_attempt_at) return "Waits for the answer to the action before it";
  if (problem) return problem.title;
  return action.wait ? `The automation waits ${waitText(action.wait)}` : "It is next";
};

const outputName = ({ number }: OutputRow) => `Output ${number}`;

/** What still waits for its time, the next first. */
export const QueueView = ({ refreshEvery }: { refreshEvery: number | false }) => {
  const navigate = useNavigate();
  const confirm = useConfirm();
  const table = useServerTable<OutputRow>({
    endpoint: "/automation-outputs",
    rowsKey: "outputs",
    params: { queue: 1 },
    refreshEvery,
  });

  const handleRunNow = async (outputs: OutputRow[]) => {
    await runBulk(outputs, ({ id }) => outputService.runNow(id), {
      noun: "output",
      verb: "started",
      nameOf: outputName,
    });
    table.refresh();
  };

  const handleCancel = async (outputs: OutputRow[]) => {
    const agreed = await confirm({
      title: outputs.length === 1 ? `Cancel output ${outputs[0].number}?` : `Cancel ${outputs.length} outputs?`,
      description: "It will not be done, and neither will actions that need its answer. This can't be undone.",
      confirmText: "Cancel it",
      cancelText: "Keep it",
      variant: "destructive",
    });
    if (!agreed) return;
    await runBulk(outputs, ({ id }) => outputService.cancel(id), {
      noun: "output",
      verb: "cancelled",
      nameOf: outputName,
    });
    table.refresh();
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
      field: "next_attempt_at",
      headerName: "Runs at",
      width: 170,
      filterable: false,
      format: ({ next_attempt_at }) => next_attempt_at && formatDateTime(next_attempt_at),
    },
    { field: "reason", headerName: "Why it waits", width: 260, sortable: false, filterable: false, format: reasonOf },
    { field: "format", serverField: "kind", headerName: "Format", width: 120 },
    { field: "receiver", headerName: "Receiver", width: 170 },
    {
      field: "record_label",
      headerName: "Record",
      width: 200,
      filterable: false,
      format: ({ run }) => run.record_label,
    },
    { field: "automation", headerName: "Automation", width: 200, format: ({ run }) => run.automation.name },
    {
      field: "actions",
      headerName: "Actions",
      width: 100,
      sortable: false,
      filterable: false,
      sticky: "right",
      renderCell: (output) =>
        isAllowed(output, "automation.manageOutput") && (
          <div className="flex gap-1">
            {canRunNow(output) && <IconButton label="Run now" icon={Play} onClick={() => handleRunNow([output])} />}
            <IconButton label="Cancel" icon={X} danger onClick={() => handleCancel([output])} />
          </div>
        ),
    },
  ];

  return (
    <ServerGrid
      table={table}
      columns={columns}
      label="Loading the queue"
      onRowClick={({ id }) => navigate(automationUrls.output(id))}
      bulkActions={(selected) => (
        <>
          <AllowedRowsButton rows={selected.filter(canRunNow)} rule="automation.manageOutput" onClick={handleRunNow}>
            <Play />
            Run now
          </AllowedRowsButton>
          <AllowedRowsButton rows={selected} rule="automation.manageOutput" onClick={handleCancel}>
            <X />
            Cancel
          </AllowedRowsButton>
        </>
      )}
      empty={
        <EmptyState
          icon={CalendarClock}
          title="Nothing is waiting"
          description="Actions that wait for their time, and those that are tried again later, show up here."
        />
      }
    />
  );
};
