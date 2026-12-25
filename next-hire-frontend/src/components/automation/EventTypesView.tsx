import { Trash2, Zap } from "lucide-react";
import { Link } from "react-router-dom";
import { IconButton } from "@/components/shared/IconButton";
import { ToneBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { DataGrid, type DataGridColumn } from "@/components/ui/data-grid";
import { useConfirm } from "@/hooks/use-confirm";
import { useAction } from "@/hooks/useAction";
import { useAutomations } from "@/hooks/useAutomations";
import { automationUrls, eventText, moduleLabel } from "@/lib/automations";
import { automationService, type Catalogue } from "@/services/automationService";

const OWN = "Created by you";

interface EventTypesViewProps {
  catalogue: Catalogue;
  onChanged: () => void;
}

/** Everything an automation can react to, and which automations do. */
export const EventTypesView = ({ catalogue, onChanged }: EventTypesViewProps) => {
  const { data: automations } = useAutomations();
  const { runAndConfirm } = useAction();
  const confirm = useConfirm();

  const rows = catalogue.events.map((event) => ({
    id: event.type,
    label: event.label,
    module: moduleLabel(catalogue, event.module),
    when: eventText(catalogue, event),
    origin: event.type.startsWith("custom:") ? OWN : "Built-In",
    used: automations?.filter(({ event_type }) => event_type === event.type).length,
  }));
  type EventRow = (typeof rows)[number];

  const handleDelete = async ({ id, label }: EventRow) => {
    const agreed = await confirm({
      title: `Delete ${label}?`,
      description: "This action cannot be undone.",
      confirmText: "Delete",
      variant: "destructive",
    });
    if (!agreed) return;
    const messages = { success: "Trigger deleted", failure: "Couldn't delete the trigger" };
    if (await runAndConfirm(() => automationService.removeEventType(id), messages)) onChanged();
  };

  const columns: DataGridColumn<EventRow>[] = [
    { field: "label", headerName: "Trigger", width: 230, filterable: false },
    { field: "module", headerName: "About", width: 140 },
    { field: "when", headerName: "Condition", width: 280, filterable: false },
    {
      field: "origin",
      headerName: "Origin",
      width: 120,
      renderCell: ({ origin }) => <ToneBadge tone={origin === OWN ? "purple" : "gray"}>{origin}</ToneBadge>,
    },
    { field: "used", headerName: "Events", width: 110, filterable: false },
    { field: "id", headerName: "Webhook Name", width: 220, filterable: false, hidden: true },
    {
      field: "actions",
      headerName: "Actions",
      width: 150,
      sortable: false,
      filterable: false,
      sticky: "right",
      renderCell: (row) => (
        <div className="flex items-center gap-1">
          <Button asChild variant="ghost" size="sm">
            <Link to={automationUrls.create({ event: row.id })}>
              <Zap />
              Create Event
            </Link>
          </Button>
          {row.origin === OWN && (
            <IconButton label="Delete Trigger" icon={Trash2} danger onClick={() => handleDelete(row)} />
          )}
        </div>
      ),
    },
  ];

  return (
    <Card>
      <CardContent className="p-0">
        <DataGrid rows={rows} columns={columns} />
      </CardContent>
    </Card>
  );
};
