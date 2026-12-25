import { FilterSelect } from "@/components/shared/FilterBar";
import { SimpleTable } from "@/components/shared/SimpleTable";
import { EmptyState } from "@/components/shared/States";
import { SearchInput } from "@/components/shared/SearchInput";
import { PageHeader } from "@/components/shared/PageHeader";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Plus,
  Activity,
  Zap,
  Settings as SettingsIcon,
  AlertTriangle,
  CheckCircle,
  XCircle,
  Clock,
} from "lucide-react";

const STATUS_OPTIONS = [
  { value: "active", label: "Active" },
  { value: "inactive", label: "Inactive" },
  { value: "pending", label: "Pending" },
];

const EventManager = () => {
  const [customIntegrationsEnabled, setCustomIntegrationsEnabled] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [filterStatus, setFilterStatus] = useState("all");

  // Mock event data
  const events = [
    {
      id: 1,
      module: "Job",
      field: "-",
      changeType: "Created",
      before: "-",
      after: "Job.Create",
      eventId: "Job.Create",
      webhookBinding: "asynchronous",
      synchronous: "asynchronous",
      status: "Active",
      remarks: "Trigger webhook to enrich data and update Vector database",
    },
    {
      id: 2,
      module: "Candidate",
      field: "status",
      changeType: "Updated",
      before: "Applied",
      after: "Interviewed",
      eventId: "Candidate.StatusChange",
      webhookBinding: "synchronous",
      synchronous: "synchronous",
      status: "Active",
      remarks: "Real-time status update notification",
    },
    {
      id: 3,
      module: "Submission",
      field: "-",
      changeType: "Created",
      before: "-",
      after: "Submission.Create",
      eventId: "Submission.Create",
      webhookBinding: "asynchronous",
      synchronous: "asynchronous",
      status: "Inactive",
      remarks: "Temporarily disabled for maintenance",
    },
    {
      id: 4,
      module: "Interview",
      field: "scheduled_date",
      changeType: "Updated",
      before: "null",
      after: "DateTime",
      eventId: "Interview.Schedule",
      webhookBinding: "synchronous",
      synchronous: "synchronous",
      status: "Active",
      remarks: "Send calendar invites immediately",
    },
  ];

  const filteredEvents = events.filter((event) => {
    const matchesSearch =
      event.module.toLowerCase().includes(searchQuery.toLowerCase()) ||
      event.eventId.toLowerCase().includes(searchQuery.toLowerCase()) ||
      event.remarks.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesFilter = filterStatus === "all" || event.status.toLowerCase() === filterStatus.toLowerCase();
    return matchesSearch && matchesFilter;
  });

  const getStatusIcon = (status: string) => {
    switch (status.toLowerCase()) {
      case "active":
        return <CheckCircle className="size-4 text-green-600" />;
      case "inactive":
        return <XCircle className="size-4 text-red-600" />;
      case "pending":
        return <Clock className="size-4 text-yellow-600" />;
      default:
        return <AlertTriangle className="size-4 text-muted-foreground" />;
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Event Manager"
        description="Manage and monitor system events and workflows"
        actions={
          <Button>
            <Plus />
            Add Event
          </Button>
        }
      />

      {/* Event Management Toggle */}
      <Card className="border border-border shadow-sm">
        <CardHeader>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-blue-100 rounded-lg">
                <SettingsIcon className="size-6 text-blue-600" />
              </div>
              <div>
                <CardTitle>Event Management</CardTitle>
                <p className="text-sm text-muted-foreground mt-1">Manage custom event bindings and webhook triggers</p>
              </div>
            </div>
            <Switch
              aria-label="Event management"
              checked={customIntegrationsEnabled}
              onCheckedChange={setCustomIntegrationsEnabled}
            />
          </div>
        </CardHeader>
      </Card>

      {customIntegrationsEnabled && (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center gap-2 justify-between">
              <CardTitle className="flex items-center gap-2">
                <Activity className="size-5" />
                Event Bindings
              </CardTitle>
              <div className="flex flex-wrap items-center gap-4">
                {/* Search */}
                <SearchInput
                  value={searchQuery}
                  onChange={setSearchQuery}
                  placeholder="Search events..."
                  className="w-64"
                />

                {/* Filter */}
                <FilterSelect
                  label="Status"
                  allLabel="All statuses"
                  value={filterStatus}
                  onChange={setFilterStatus}
                  options={STATUS_OPTIONS}
                />
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <div className="rounded-lg border border-border overflow-hidden">
              <SimpleTable
                rows={filteredEvents}
                rowKey={(event) => String(event.id)}
                columns={[
                  { header: "Module", className: "font-medium", cell: (event) => event.module },
                  { header: "Field", cell: (event) => event.field },
                  { header: "Change Type", cell: (event) => event.changeType },
                  { header: "Before", cell: (event) => event.before },
                  { header: "After", cell: (event) => event.after },
                  {
                    header: "Event ID",
                    cell: (event) => <code className="text-sm bg-muted px-2 py-1 rounded">{event.eventId}</code>,
                  },
                  {
                    header: "Webhook Binding",
                    cell: (event) => (
                      <Select defaultValue={event.webhookBinding}>
                        <SelectTrigger className="w-40" aria-label="Webhook binding">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="asynchronous">Asynchronous</SelectItem>
                          <SelectItem value="synchronous">Synchronous</SelectItem>
                        </SelectContent>
                      </Select>
                    ),
                  },
                  {
                    header: "Synchronous",
                    cell: (event) => (
                      <Select defaultValue={event.synchronous}>
                        <SelectTrigger className="w-40" aria-label="Synchronous">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="asynchronous">Asynchronous</SelectItem>
                          <SelectItem value="synchronous">Synchronous</SelectItem>
                        </SelectContent>
                      </Select>
                    ),
                  },
                  {
                    header: "Status",
                    cell: (event) => (
                      <div className="flex items-center gap-2">
                        {getStatusIcon(event.status)}
                        <StatusBadge kind="setup" value={event.status} />
                      </div>
                    ),
                  },
                  { header: "Remarks", className: "max-w-xs", cell: (event) => event.remarks },
                ]}
              />
            </div>

            {filteredEvents.length === 0 && (
              <EmptyState
                icon={Activity}
                title="No events found"
                description={
                  searchQuery || filterStatus !== "all"
                    ? "Try adjusting your search or filter criteria."
                    : "Get started by creating your first event binding."
                }
              />
            )}
          </CardContent>
        </Card>
      )}

      {/* Event Statistics */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-6">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-green-100 rounded-lg">
                <CheckCircle className="size-5 text-green-600" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Active Events</p>
                <p className="text-2xl font-bold">{events.filter((e) => e.status === "Active").length}</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-6">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-red-100 rounded-lg">
                <XCircle className="size-5 text-red-600" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Inactive Events</p>
                <p className="text-2xl font-bold">{events.filter((e) => e.status === "Inactive").length}</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-6">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-blue-100 rounded-lg">
                <Zap className="size-5 text-blue-600" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Sync Events</p>
                <p className="text-2xl font-bold">{events.filter((e) => e.synchronous === "synchronous").length}</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-6">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-purple-100 rounded-lg">
                <Activity className="size-5 text-purple-600" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Total Events</p>
                <p className="text-2xl font-bold">{events.length}</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

export default EventManager;
