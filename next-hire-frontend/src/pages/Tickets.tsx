import { isAllowed } from "@/lib/access";
import { getErrorMessage } from "@/lib/errors";
import { useApiQuery } from "@/hooks/useApiQuery";
import { ValueFormDialog } from "@/components/shared/ValueFormDialog";
import { RowActionsTrigger } from "@/components/ActionsMenuTrigger";
import { StatCardGrid } from "@/components/shared/StatCard";
import { statusOptions, PRIORITY_OPTIONS } from "@/lib/status";
import { RefreshButton } from "@/components/shared/RefreshButton";
import { FilterBar, ALL } from "@/components/shared/FilterBar";
import { useUrlFilters } from "@/hooks/useUrlFilters";
import { PageHeader } from "@/components/shared/PageHeader";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Ticket as TicketIcon,
  Plus,
  Clock,
  AlertCircle,
  CheckCircle,
  XCircle,
  User,
  Calendar,
  Eye,
  Pencil,
  Trash2,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { EmptyState, ErrorState } from "@/components/shared/States";
import { useAccess } from "@/hooks/useAccess";
import { useConfirm } from "@/hooks/use-confirm";
import { formatDate } from "@/lib/format";
import type { TicketState } from "@/lib/ticketDraft";
import { ticketFields } from "@/lib/ticketFields";
import { withoutEmpty } from "@/lib/valueForm";
import { useTicketAssignees } from "@/hooks/useTickets";
import { editLink } from "@/lib/editLink";
import { ticketService, type CreateTicketRequest, type Ticket } from "@/services/ticketService";
import { CardListSkeleton } from "@/components/Skeletons";

const pageOf = ({ id }: Ticket) => `/dashboard/tickets/${id}`;

const DEFAULT_FILTERS = { search: "", status: ALL, priority: ALL };

const Tickets = () => {
  const { may } = useAccess();
  const confirm = useConfirm();
  const isStaff = may("ticket.assign");

  const {
    data,
    loading,
    refreshing,
    error,
    refresh: loadTickets,
  } = useApiQuery({
    key: ["tickets"],
    load: async () => (await ticketService.getTickets()).data.tickets,
    failureMessage: "Couldn't load tickets",
  });
  const tickets = data ?? [];
  const assignees = useTicketAssignees();

  const { filters, setFilters, clearFilters } = useUrlFilters(DEFAULT_FILTERS);

  // Another page may have sent the person here with a ticket to finish.
  const navigate = useNavigate();
  const { state, pathname } = useLocation();
  const draft = (state as Partial<TicketState> | null)?.ticket;
  const [isNewTicketOpen, setIsNewTicketOpen] = useState(!!draft);
  const [creating, setCreating] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const closeNewTicket = () => {
    setIsNewTicketOpen(false);
    if (draft) navigate(pathname, { replace: true });
  };

  const handleCreateTicket = async (values: Record<string, unknown>) => {
    try {
      setCreating(true);
      await ticketService.createTicket(withoutEmpty(values) as unknown as CreateTicketRequest);
      toast.success("Ticket created");
      closeNewTicket();
      loadTickets();
    } catch (err) {
      toast.error(getErrorMessage(err, "Couldn't create ticket"));
    } finally {
      setCreating(false);
    }
  };

  const handleDeleteTicket = async (ticket: Ticket) => {
    if (
      !(await confirm({
        title: `Delete ${ticket.ticket_number}?`,
        description: "This action cannot be undone.",
        confirmText: "Delete",
        variant: "destructive",
      }))
    ) {
      return;
    }
    try {
      setDeletingId(ticket.id);
      await ticketService.deleteTicket(ticket.id);
      toast.success("Ticket deleted");
      loadTickets();
    } catch (err) {
      toast.error(getErrorMessage(err, "Couldn't delete ticket"));
    } finally {
      setDeletingId(null);
    }
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case "open":
        return <AlertCircle className="size-4 text-red-500" />;
      case "in-progress":
        return <Clock className="size-4 text-yellow-500" />;
      case "resolved":
        return <CheckCircle className="size-4 text-green-500" />;
      case "closed":
        return <XCircle className="size-4 text-muted-foreground" />;
      default:
        return <TicketIcon className="size-4 text-muted-foreground/70" />;
    }
  };

  const filteredTickets = tickets.filter((ticket) => {
    const term = filters.search.toLowerCase();
    const matchesSearch =
      ticket.title.toLowerCase().includes(term) ||
      ticket.description.toLowerCase().includes(term) ||
      ticket.ticket_number.toLowerCase().includes(term);
    const matchesStatus = filters.status === "all" || ticket.status === filters.status;
    const matchesPriority = filters.priority === "all" || ticket.priority === filters.priority;
    return matchesSearch && matchesStatus && matchesPriority;
  });

  const ticketStats = {
    total: tickets.length,
    open: tickets.filter((t) => t.status === "open").length,
    inProgress: tickets.filter((t) => t.status === "in-progress").length,
    resolved: tickets.filter((t) => t.status === "resolved").length,
    closed: tickets.filter((t) => t.status === "closed").length,
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <PageHeader
        title="Support Tickets"
        description={isStaff ? "Manage and track support requests" : "Track your support requests"}
        actions={
          <>
            <RefreshButton onClick={loadTickets} loading={refreshing} />
            <Button onClick={() => setIsNewTicketOpen(true)}>
              <Plus />
              Create Ticket
            </Button>
          </>
        }
      />

      <StatCardGrid
        loading={loading}
        activeId={filters.status}
        cards={[
          { id: ALL, title: "Total", value: ticketStats.total, icon: TicketIcon, tone: "blue" as const },
          { id: "open", title: "Open", value: ticketStats.open, icon: AlertCircle, tone: "red" as const },
          {
            id: "in-progress",
            title: "In Progress",
            value: ticketStats.inProgress,
            icon: Clock,
            tone: "amber" as const,
          },
          { id: "resolved", title: "Resolved", value: ticketStats.resolved, icon: CheckCircle, tone: "green" as const },
          { id: "closed", title: "Closed", value: ticketStats.closed, icon: XCircle, tone: "gray" as const },
        ].map((card) => ({ ...card, onClick: () => setFilters({ status: card.id }) }))}
      />

      <FilterBar
        search={{
          value: filters.search,
          onChange: (search) => setFilters({ search }),
          placeholder: "Search tickets...",
        }}
        filters={[
          {
            label: "Status",
            allLabel: "All Statuses",
            value: filters.status,
            onChange: (status) => setFilters({ status }),
            options: statusOptions("ticket"),
          },
          {
            label: "Priority",
            allLabel: "All Priorities",
            value: filters.priority,
            onChange: (priority) => setFilters({ priority }),
            options: PRIORITY_OPTIONS,
          },
        ]}
        onClear={clearFilters}
      ></FilterBar>

      {/* Tickets List */}
      {loading ? (
        <CardListSkeleton label="Loading tickets" />
      ) : error ? (
        <Card className="backdrop-blur-xl bg-white/30 border border-white/20 shadow-md">
          <CardContent className="p-0">
            <ErrorState message={error} onRetry={loadTickets} />
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {filteredTickets.map((ticket) => (
            <Card
              key={ticket.id}
              className="backdrop-blur-xl bg-white/30 border border-white/20 shadow-md hover:shadow-lg transition-all duration-300"
            >
              <CardContent className="p-6">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1 space-y-3 min-w-0">
                    <div className="flex items-center gap-3">
                      {getStatusIcon(ticket.status)}
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-sm tabular-nums text-muted-foreground shrink-0">
                          {ticket.ticket_number}
                        </span>
                        <h2 className="truncate font-semibold text-foreground">
                          <Link to={pageOf(ticket)} className="hover:underline">
                            {ticket.title}
                          </Link>
                        </h2>
                      </div>
                    </div>

                    <p className="text-muted-foreground text-sm line-clamp-2">{ticket.description}</p>

                    <div className="flex flex-wrap items-center gap-4 text-sm text-muted-foreground">
                      <div className="flex items-center gap-1">
                        <User className="size-4" />
                        <span>{ticket.assignee_name ? `Assigned to ${ticket.assignee_name}` : "Unassigned"}</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <Calendar className="size-4" />
                        <span>Created {formatDate(ticket.created_at)}</span>
                      </div>
                      <span className="text-muted-foreground">·</span>
                      <span>Reported by {ticket.reporter_name}</span>
                    </div>
                  </div>

                  <div className="flex items-start gap-3 shrink-0">
                    <div className="flex flex-col gap-2">
                      <StatusBadge kind="ticket" value={ticket.status} />
                      <StatusBadge kind="priority" value={ticket.priority} />
                    </div>

                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <RowActionsTrigger disabled={deletingId === ticket.id} />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => navigate(pageOf(ticket))}>
                          <Eye />
                          View Details
                        </DropdownMenuItem>
                        {isAllowed(ticket, "ticket.manage") && (
                          <DropdownMenuItem onClick={() => navigate(editLink(pageOf(ticket)))}>
                            <Pencil />
                            Edit Ticket
                          </DropdownMenuItem>
                        )}
                        {isAllowed(ticket, "ticket.delete") && (
                          <DropdownMenuItem variant="destructive" onClick={() => handleDeleteTicket(ticket)}>
                            <Trash2 />
                            Delete
                          </DropdownMenuItem>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}

          {filteredTickets.length === 0 && (
            <Card className="backdrop-blur-xl bg-white/30 border border-white/20 shadow-md">
              <CardContent className="p-8">
                <EmptyState
                  icon={TicketIcon}

                  title="No tickets found"
                  description={
                    tickets.length === 0
                      ? isStaff
                        ? "No support tickets have been filed yet."
                        : "You haven't filed any support tickets yet."
                      : "Try adjusting your search criteria or create a new ticket."
                  }
                />
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {isNewTicketOpen && (
        <ValueFormDialog
          title="Create Ticket"
          description="Tell us what went wrong and how urgent it is."
          confirmText="Create Ticket"
          size="lg"
          fields={ticketFields({ assignees, isNew: true })}
          record={draft}
          busy={creating}
          onSave={(values) => void handleCreateTicket(values)}
          onClose={closeNewTicket}
        />
      )}
    </div>
  );
};

export default Tickets;
