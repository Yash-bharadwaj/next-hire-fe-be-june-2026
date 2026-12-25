import { useEffect, useState } from "react";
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
import { cancelQuestion, canRunNow } from "./outputActions";
import { ServerGrid } from "./ServerGrid";

/** Why an output isn't done yet. */
const reasonOf = ({ problem, next_attempt_at, action }: OutputRow): string => {
  if (!next_attempt_at) return "Waits for the answer to the action before it";
  if (problem) return problem.title;
  return action.wait ? `The event waits ${waitText(action.wait)}` : "It is next";
};

const outputName = ({ number }: OutputRow) => `Output ${number}`;

/** How long the list keeps looking whether what was started is done, and how often. */
const WATCHED_MS = 15_000;
const WATCH_EVERY_MS = 1500;

/** What still waits for its time, the next first. */
export const QueueView = ({ refreshEvery }: { refreshEvery: number | false }) => {
  const navigate = useNavigate();
  const confirm = useConfirm();
  const [isWatching, setIsWatching] = useState(false);
  useEffect(() => {
    if (!isWatching) return;
    const timer = setTimeout(() => setIsWatching(false), WATCHED_MS);
    return () => clearTimeout(timer);
  }, [isWatching]);
  const table = useServerTable<OutputRow>({
    endpoint: "/automation-outputs",
    rowsKey: "outputs",
    params: { queue: 1 },
    refreshEvery: isWatching ? WATCH_EVERY_MS : refreshEvery,
  });

  const handleRunNow = async (outputs: OutputRow[]) => {
    await runBulk(outputs, ({ id }) => outputService.runNow(id), {
      noun: "output",
      verb: "started",
      nameOf: outputName,
    });
    setIsWatching(true);
    table.refresh();
  };

  const handleCancel = async (outputs: OutputRow[]) => {
    if (!(await confirm(cancelQuestion(outputs)))) return;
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
      headerName: "Runs At",
      width: 170,
      filterable: false,
      whole: true,
      format: ({ next_attempt_at }) => next_attempt_at && formatDateTime(next_attempt_at),
    },
    { field: "reason", headerName: "Waiting For", width: 260, sortable: false, filterable: false, format: reasonOf },
    { field: "format", serverField: "kind", headerName: "Format", width: 120 },
    { field: "receiver", headerName: "Receiver", width: 170 },
    {
      field: "record_label",
      headerName: "Record",
      width: 200,
      filterable: false,
      format: ({ run }) => run.record_label,
    },
    { field: "automation", headerName: "Event", width: 200, format: ({ run }) => run.automation.name },
    {
      field: "actions",
      headerName: "Actions",
      width: 100,
      sortable: false,
      filterable: false,
      sticky: "right",
      renderCell: (output) =>
        isAllowed(output, "automation.manageOutput") && (
          <div className="-my-1.5 flex gap-1">
            {canRunNow(output) && <IconButton label="Run Now" icon={Play} onClick={() => handleRunNow([output])} />}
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
