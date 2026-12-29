import { isAllowed } from "@/lib/access";
import { getErrorMessage } from "@/lib/errors";
import { useApiQuery } from "@/hooks/useApiQuery";
import { Field } from "@/components/shared/Field";
import { RowActionsTrigger } from "@/components/ActionsMenuTrigger";
import { StatCardGrid } from "@/components/shared/StatCard";
import { statusOptions, PRIORITY_OPTIONS } from "@/lib/status";
import { RefreshButton } from "@/components/shared/RefreshButton";
import { FilterBar, ALL } from "@/components/shared/FilterBar";
import { useUrlFilters } from "@/hooks/useUrlFilters";
import { PageHeader } from "@/components/shared/PageHeader";
import { AgentsOfRecord } from "@/components/automation/reports/RecordAgentsCard";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogDescription,
} from "@/components/ui/dialog";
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
import { ticketService, Ticket, TicketStatus, TicketPriority, TICKET_CATEGORIES } from "@/services/ticketService";
import { CardListSkeleton } from "@/components/Skeletons";

interface TicketFormState {
  title: string;
  description: string;
  category: string;
  priority: TicketPriority;
  assignee_id: string;
}

const EMPTY_FORM: TicketFormState = {
  title: "",
  description: "",
  category: "",
  priority: "medium",
  assignee_id: "",
};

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
  const { data: assigneesData } = useApiQuery({
    key: ["tickets", "assignees"],
    load: async () => (await ticketService.getAssignees()).data.assignees,
    enabled: isStaff,
    failureMessage: "Couldn't load the people a ticket can be assigned to",
  });
  const assignees = assigneesData ?? [];

  const { filters, setFilters, clearFilters } = useUrlFilters(DEFAULT_FILTERS);

  // Another page may have sent the person here with a ticket to finish.
  const navigate = useNavigate();
  const { state, pathname } = useLocation();
  const draft = (state as Partial<TicketState> | null)?.ticket;
  const [isNewTicketOpen, setIsNewTicketOpen] = useState(!!draft);
  const [newTicket, setNewTicket] = useState<TicketFormState>({ ...EMPTY_FORM, ...draft });
  const [creating, setCreating] = useState(false);

  const [viewingTicket, setViewingTicket] = useState<Ticket | null>(null);
  const [editingTicket, setEditingTicket] = useState<Ticket | null>(null);
  const [editForm, setEditForm] = useState<TicketFormState & { status: TicketStatus }>({
    ...EMPTY_FORM,
    status: "open",
  });
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const resetNewTicketForm = () => {
    setNewTicket(EMPTY_FORM);
    if (draft) navigate(pathname, { replace: true });
  };

  const handleCreateTicket = async () => {
    if (!newTicket.title.trim() || !newTicket.description.trim() || !newTicket.category) {
      toast.error("Title, category, and description are required");
      return;
    }
    try {
      setCreating(true);
      await ticketService.createTicket({
        title: newTicket.title.trim(),
        description: newTicket.description.trim(),
        category: newTicket.category,
        priority: newTicket.priority,
        assignee_id: isStaff && newTicket.assignee_id ? newTicket.assignee_id : undefined,
      });
      toast.success("Ticket created");
      setIsNewTicketOpen(false);
      resetNewTicketForm();
      loadTickets();
    } catch (err) {
      toast.error(getErrorMessage(err, "Couldn't create ticket"));
    } finally {
      setCreating(false);
    }
  };

  const openEditDialog = (ticket: Ticket) => {
    setEditingTicket(ticket);
    setEditForm({
      title: ticket.title,
      description: ticket.description,
      category: ticket.category,
      priority: ticket.priority,
      assignee_id: ticket.assignee_id || "",
      status: ticket.status,
    });
  };

  const handleSaveEdit = async () => {
    if (!editingTicket) return;
    if (!editForm.title.trim() || !editForm.description.trim() || !editForm.category) {
      toast.error("Title, category, and description are required");
      return;
    }
    try {
      setSaving(true);
      await ticketService.updateTicket(editingTicket.id, {
        title: editForm.title.trim(),
        description: editForm.description.trim(),
        category: editForm.category,
        priority: editForm.priority,
        status: editForm.status,
        assignee_id: editForm.assignee_id || null,
      });
      toast.success("Ticket updated");
      setEditingTicket(null);
      loadTickets();
    } catch (err) {
      toast.error(getErrorMessage(err, "Couldn't update ticket"));
    } finally {
      setSaving(false);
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

  const renderTicketFormFields = (
    form: TicketFormState,
    setForm: (updater: (f: TicketFormState) => TicketFormState) => void,
  ) => (
    <>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Title" htmlFor="title" required>
          <Input
            id="title"
            placeholder="Brief description of the issue"
            value={form.title}
            onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
          />
        </Field>
        <Field label="Category" htmlFor="category" required>
          <Select value={form.category} onValueChange={(v) => setForm((f) => ({ ...f, category: v }))}>
            <SelectTrigger id="category">
              <SelectValue placeholder="Select category" />
            </SelectTrigger>
            <SelectContent>
              {TICKET_CATEGORIES.map((cat) => (
                <SelectItem key={cat} value={cat}>
                  {cat}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Priority" htmlFor="priority">
          <Select
            value={form.priority}
            onValueChange={(v) => setForm((f) => ({ ...f, priority: v as TicketPriority }))}
          >
            <SelectTrigger id="priority">
              <SelectValue placeholder="Select priority" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="high">High</SelectItem>
              <SelectItem value="medium">Medium</SelectItem>
              <SelectItem value="low">Low</SelectItem>
            </SelectContent>
          </Select>
        </Field>
        {isStaff && (
          <Field label="Assign To" htmlFor="assignee">
            <Select
              value={form.assignee_id || "unassigned"}
              onValueChange={(v) => setForm((f) => ({ ...f, assignee_id: v === "unassigned" ? "" : v }))}
            >
              <SelectTrigger id="assignee">
                <SelectValue placeholder="Select assignee" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="unassigned">Unassigned</SelectItem>
                {assignees.map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    {a.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        )}
      </div>
      <Field label="Description" htmlFor="description" required>
        <Textarea
          id="description"
          placeholder="Detailed description of the issue..."
          className="min-h-[100px]"
          value={form.description}
          onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
        />
      </Field>
    </>
  );

  return (
    <div className="space-y-4">
      {/* Header */}
      <PageHeader
        title="Support Tickets"
        description={isStaff ? "Manage and track support requests" : "Track your support requests"}
        actions={
          <>
            <RefreshButton onClick={loadTickets} loading={refreshing} />
            <Dialog
              open={isNewTicketOpen}
              onOpenChange={(open) => {
                setIsNewTicketOpen(open);
                if (!open) resetNewTicketForm();
              }}
            >
              <DialogTrigger asChild>
                <Button>
                  <Plus />
                  Create Ticket
                </Button>
              </DialogTrigger>
              <DialogContent size="lg">
                <DialogHeader>
                  <DialogTitle>Create Ticket</DialogTitle>
                  <DialogDescription>Tell us what went wrong and how urgent it is.</DialogDescription>
                </DialogHeader>
                <div className="space-y-4">
                  {renderTicketFormFields(newTicket, setNewTicket)}
                  <DialogFooter>
                    <Button
                      variant="outline"
                      onClick={() => {
                        setIsNewTicketOpen(false);
                        resetNewTicketForm();
                      }}
                      disabled={creating}
                    >
                      Cancel
                    </Button>
                    <Button onClick={handleCreateTicket} loading={creating}>
                      Create Ticket
                    </Button>
                  </DialogFooter>
                </div>
              </DialogContent>
            </Dialog>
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
                        <h2 className="font-semibold text-foreground truncate">{ticket.title}</h2>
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
                        <DropdownMenuItem onClick={() => setViewingTicket(ticket)}>
                          <Eye />
                          View Details
                        </DropdownMenuItem>
                        {isAllowed(ticket, "ticket.manage") && (
                          <DropdownMenuItem onClick={() => openEditDialog(ticket)}>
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

      {/* View Ticket Dialog */}
      <Dialog open={!!viewingTicket} onOpenChange={(open) => !open && setViewingTicket(null)}>
        <DialogContent>
          {viewingTicket && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <span className="text-sm tabular-nums text-muted-foreground">{viewingTicket.ticket_number}</span>
                  {viewingTicket.title}
                </DialogTitle>
                <DialogDescription>{viewingTicket.category}</DialogDescription>
              </DialogHeader>
              <div className="space-y-4 text-sm">
                <div className="flex items-center gap-2">
                  <StatusBadge kind="ticket" value={viewingTicket.status} />
                  <StatusBadge kind="priority" value={viewingTicket.priority} />
                </div>
                <p className="text-foreground/80 whitespace-pre-wrap">{viewingTicket.description}</p>
                <div className="space-y-1 text-muted-foreground">
                  <div className="flex items-center gap-2">
                    <User className="size-4" /> Reported by {viewingTicket.reporter_name}
                  </div>
                  <div className="flex items-center gap-2">
                    <User className="size-4" />
                    {viewingTicket.assignee_name ? `Assigned to ${viewingTicket.assignee_name}` : "Unassigned"}
                  </div>
                  <div className="flex items-center gap-2">
                    <Calendar className="size-4" /> Created {formatDate(viewingTicket.created_at)}
                  </div>
                  <div className="flex items-center gap-2">
                    <Calendar className="size-4" /> Updated {formatDate(viewingTicket.updated_at)}
                  </div>
                </div>
              </div>
              <AgentsOfRecord module="ticket" recordId={viewingTicket.id} />
              <DialogFooter>
                <Button variant="outline" onClick={() => setViewingTicket(null)}>
                  Close
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Edit Ticket Dialog (staff only) */}
      <Dialog open={!!editingTicket} onOpenChange={(open) => !open && setEditingTicket(null)}>
        <DialogContent size="lg">
          <DialogHeader>
            <DialogTitle>Edit Ticket {editingTicket?.ticket_number}</DialogTitle>
            <DialogDescription>Change the details or move it to another status.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            {renderTicketFormFields(editForm, (updater) => setEditForm((f) => ({ ...updater(f), status: f.status })))}
            <Field label="Status" htmlFor="status">
              <Select
                value={editForm.status}
                onValueChange={(v) => setEditForm((f) => ({ ...f, status: v as TicketStatus }))}
              >
                <SelectTrigger id="status">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="open">Open</SelectItem>
                  <SelectItem value="in-progress">In Progress</SelectItem>
                  <SelectItem value="resolved">Resolved</SelectItem>
                  <SelectItem value="closed">Closed</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <DialogFooter>
              <Button variant="outline" onClick={() => setEditingTicket(null)} disabled={saving}>
                Cancel
              </Button>
              <Button onClick={handleSaveEdit} loading={saving}>
                Save Changes
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default Tickets;
