import { useNavigate, useParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Calendar, FileText, Info, Tag, Trash2, User } from "lucide-react";
import { AgentsOfRecord } from "@/components/automation/reports/RecordAgentsCard";
import { DetailSkeleton } from "@/components/Skeletons";
import { DetailHeader } from "@/components/shared/DetailHeader";
import { Fact, FactGrid } from "@/components/shared/Facts";
import { IconCard } from "@/components/shared/IconCard";
import { EditableFields, EditButtons, EditBar } from "@/components/shared/RecordEdit";
import { RefreshButton } from "@/components/shared/RefreshButton";
import { RecordError } from "@/components/shared/States";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import { useAction } from "@/hooks/useAction";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useConfirm } from "@/hooks/use-confirm";
import { useGoBack } from "@/hooks/useGoBack";
import { useRecordEdit } from "@/hooks/useRecordEdit";
import { useTicketAssignees } from "@/hooks/useTickets";
import { isAllowed } from "@/lib/access";
import { formatDateTime } from "@/lib/format";
import { ticketFields } from "@/lib/ticketFields";
import { ticketService, type UpdateTicketRequest } from "@/services/ticketService";

const LIST_PATH = "/dashboard/tickets";
const DETAILS = ["title", "category", "priority", "status", "assignee_id"];

const TicketDetail = () => {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const goBack = useGoBack(LIST_PATH);
  const confirm = useConfirm();
  const queryClient = useQueryClient();
  const assignees = useTicketAssignees();
  const {
    data: ticket,
    loading,
    refreshing,
    error,
    errorStatus,
    refresh,
  } = useApiQuery({
    key: ["tickets", id],
    load: async () => (await ticketService.getTicket(id)).data.ticket,
    failureMessage: "Couldn't load the ticket",
  });
  const saving = useAction();
  const deleting = useAction();
  const mayManage = isAllowed(ticket, "ticket.manage");
  const fields = ticketFields({ assignees });
  const refreshAll = () => queryClient.invalidateQueries({ queryKey: ["tickets"] });

  const edit = useRecordEdit({
    record: ticket ?? undefined,
    fieldsOf: () => fields,
    allFields: fields,
    mayEdit: mayManage,
    onSave: async (changes) => {
      const isSaved = await saving.runAndConfirm(() => ticketService.updateTicket(id, changes as UpdateTicketRequest), {
        success: "Ticket updated",
        failure: "Couldn't update ticket",
      });
      if (isSaved) await refreshAll();
      return isSaved;
    },
  });

  if (loading) return <DetailSkeleton label="Loading ticket" />;
  if (error || !ticket) return <RecordError what="ticket" error={error} errorStatus={errorStatus} onRetry={refresh} />;

  const handleDelete = async () => {
    const agreed = await confirm({
      title: `Delete ${ticket.ticket_number}?`,
      description: "This can't be undone.",
      confirmText: "Delete",
      variant: "destructive",
    });
    if (!agreed) return;
    const isDeleted = await deleting.runAndConfirm(() => ticketService.deleteTicket(ticket.id), {
      success: "Ticket deleted",
      failure: "Couldn't delete ticket",
    });
    if (!isDeleted) return;
    navigate(LIST_PATH, { replace: true });
    queryClient.removeQueries({ queryKey: ["tickets", id] });
    await refreshAll();
  };

  return (
    <div className="space-y-4">
      <DetailHeader
        recordId={ticket.ticket_number}
        title={ticket.title}
        onBack={() => void edit.leave(goBack)}
        badges={
          <>
            <StatusBadge kind="ticket" value={ticket.status} />
            <StatusBadge kind="priority" value={ticket.priority} />
          </>
        }
        actions={
          <EditButtons label="Edit Ticket" mayEdit={mayManage} edit={edit}>
            <RefreshButton onClick={refresh} loading={refreshing} />
            {isAllowed(ticket, "ticket.delete") && (
              <Button variant="outline" onClick={() => void handleDelete()} loading={deleting.busy}>
                <Trash2 />
                Delete
              </Button>
            )}
          </EditButtons>
        }
        facts={[
          { icon: Tag, label: "Category", value: ticket.category },
          { icon: User, label: "Assigned To", value: ticket.assignee_name ?? "Nobody yet" },
          { icon: Calendar, label: "Created", value: `Created ${formatDateTime(ticket.created_at)}` },
        ]}
      />

      <EditBar edit={edit} />

      <div className="grid gap-4 lg:grid-cols-2">
        <IconCard icon={FileText} title="Description">
          <EditableFields edit={edit} names={["description"]}>
            <p className="whitespace-pre-wrap text-foreground/80 [overflow-wrap:anywhere]">{ticket.description}</p>
          </EditableFields>
        </IconCard>
        <IconCard icon={Info} title="Details">
          <EditableFields edit={edit} names={DETAILS}>
            <FactGrid columns={2}>
              <Fact label="Status">
                <StatusBadge kind="ticket" value={ticket.status} />
              </Fact>
              <Fact label="Priority">
                <StatusBadge kind="priority" value={ticket.priority} />
              </Fact>
              <Fact label="Category">{ticket.category}</Fact>
              <Fact label="Assigned To">{ticket.assignee_name ?? "Nobody yet"}</Fact>
              <Fact label="Reported By">{ticket.reporter_name}</Fact>
              <Fact label="Last Change">{formatDateTime(ticket.updated_at)}</Fact>
            </FactGrid>
          </EditableFields>
        </IconCard>
      </div>
      {!edit.editing && <AgentsOfRecord module="ticket" recordId={ticket.id} />}
    </div>
  );
};

export default TicketDetail;
