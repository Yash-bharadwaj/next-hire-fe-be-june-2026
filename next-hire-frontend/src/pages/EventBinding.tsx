import { SimpleTable } from "@/components/shared/SimpleTable";
import { Field } from "@/components/shared/Field";
import { IconButton } from "@/components/shared/IconButton";
import { formatDate, formatDateTime } from "@/lib/format";
import { SearchInput } from "@/components/shared/SearchInput";
import { PageHeader } from "@/components/shared/PageHeader";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { Settings as SettingsIcon, Play, Pause, Trash2, Pencil, Activity } from "lucide-react";

// Mock data for event bindings
const mockEventBindings = [
  {
    id: 1,
    name: "New Job Posted",
    triggerUrl: "https://hooks.zapier.com/hooks/catch/123456/job-posted",
    status: "active",
    lastTriggered: "2024-01-15 10:30:00",
    createdAt: "2024-01-10 09:15:00",
    successCount: 45,
    failureCount: 2,
  },
  {
    id: 2,
    name: "Candidate Applied",
    triggerUrl: "https://example.com/webhook/candidate-applied",
    status: "paused",
    lastTriggered: "2024-01-14 16:45:00",
    createdAt: "2024-01-08 14:20:00",
    successCount: 78,
    failureCount: 0,
  },
  {
    id: 3,
    name: "Interview Scheduled",
    triggerUrl: "https://api.company.com/events/interview",
    status: "active",
    lastTriggered: "2024-01-15 11:22:00",
    createdAt: "2024-01-05 11:10:00",
    successCount: 23,
    failureCount: 1,
  },
  {
    id: 4,
    name: "Placement Confirmed",
    triggerUrl: "https://webhook.site/placement-confirmed",
    status: "failed",
    lastTriggered: "2024-01-12 09:15:00",
    createdAt: "2024-01-01 08:00:00",
    successCount: 12,
    failureCount: 5,
  },
];

const EventBinding = () => {
  const [eventBindingEnabled, setEventBindingEnabled] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");

  const filteredBindings = mockEventBindings.filter(
    (binding) =>
      binding.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      binding.triggerUrl.toLowerCase().includes(searchTerm.toLowerCase()),
  );

  return (
    <div className="space-y-4">
      <PageHeader
        title="Event Binding"
        description="Configure custom event bindings and webhook triggers for your application"
      />

      {/* Event Binding Configuration */}
      <Card className="border border-border shadow-sm">
        <CardHeader>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-blue-100 rounded-lg">
                <SettingsIcon className="size-6 text-blue-600" />
              </div>
              <div>
                <CardTitle>Event Binding</CardTitle>
                <p className="text-sm text-muted-foreground mt-1">Manage custom event bindings and webhook triggers</p>
              </div>
            </div>
            <Switch
              aria-label="Event bindings"
              checked={eventBindingEnabled}
              onCheckedChange={setEventBindingEnabled}
            />
          </div>
        </CardHeader>
        {eventBindingEnabled && (
          <CardContent>
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">
                Configure your custom event bindings here. You can set up triggers for various application events.
              </p>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <Field label="Event Name" htmlFor="event-name">
                  <Input id="event-name" type="text" placeholder="Enter event name..." />
                </Field>
                <Field label="Trigger URL" htmlFor="trigger-url">
                  <Input id="trigger-url" type="url" placeholder="https://example.com/webhook" />
                </Field>
              </div>
              <div className="flex gap-3">
                <Button>Save Event Binding</Button>
                <Button variant="outline">Test Trigger</Button>
              </div>
            </div>
          </CardContent>
        )}
      </Card>

      {/* Event Bindings Table */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center gap-2 justify-between">
            <div>
              <CardTitle>Event Bindings</CardTitle>
              <p className="text-sm text-muted-foreground mt-1">Manage and monitor your active event bindings</p>
            </div>
            <div className="flex flex-wrap items-center gap-2 gap-3">
              <SearchInput
                value={searchTerm}
                onChange={setSearchTerm}
                placeholder="Search bindings..."
                className="w-64"
              />
              <Button>
                <Activity />
                Add Binding
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="rounded-md border">
            <SimpleTable
              rows={filteredBindings}
              rowKey={(binding) => String(binding.id)}
              emptyText={searchTerm ? "No event bindings match your search." : "No event bindings configured yet."}
              columns={[
                {
                  header: "Event Name",
                  className: "font-medium",
                  cell: (binding) => (
                    <div className="flex items-center gap-2">
                      <Activity className="size-4 text-blue-600" />
                      {binding.name}
                    </div>
                  ),
                },
                {
                  header: "Trigger URL",
                  cell: (binding) => (
                    <div className="max-w-xs truncate text-sm text-muted-foreground">{binding.triggerUrl}</div>
                  ),
                },
                { header: "Status", cell: (binding) => <StatusBadge kind="setup" value={binding.status} /> },
                {
                  header: "Success/Failure",
                  cell: (binding) => (
                    <div className="flex items-center gap-2 text-sm">
                      <span className="text-green-600 font-medium">{binding.successCount}</span>
                      <span className="text-muted-foreground">/</span>
                      <span className="text-red-600 font-medium">{binding.failureCount}</span>
                    </div>
                  ),
                },
                { header: "Last Triggered", cell: (binding) => formatDateTime(binding.lastTriggered) },
                { header: "Created", cell: (binding) => formatDate(binding.createdAt) },
                {
                  header: "Actions",
                  align: "right",
                  cell: (binding) => (
                    <div className="flex items-center justify-end gap-2">
                      <IconButton label="Edit" icon={Pencil} iconClassName="text-blue-600" />
                      <IconButton
                        label={binding.status === "active" ? "Pause" : "Start"}
                        icon={binding.status === "active" ? Pause : Play}
                        iconClassName={binding.status === "active" ? "text-yellow-600" : "text-green-600"}
                      />
                      <IconButton label="Delete" icon={Trash2} iconClassName="text-red-600" danger />
                    </div>
                  ),
                },
              ]}
            />
          </div>

          {/* Statistics Summary */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mt-6 pt-6 border-t">
            <div className="text-center">
              <div className="text-2xl font-bold text-blue-600">{mockEventBindings.length}</div>
              <div className="text-sm text-muted-foreground">Total Bindings</div>
            </div>
            <div className="text-center">
              <div className="text-2xl font-bold text-green-600">
                {mockEventBindings.filter((b) => b.status === "active").length}
              </div>
              <div className="text-sm text-muted-foreground">Active</div>
            </div>
            <div className="text-center">
              <div className="text-2xl font-bold text-emerald-600">
                {mockEventBindings.reduce((sum, b) => sum + b.successCount, 0)}
              </div>
              <div className="text-sm text-muted-foreground">Total Success</div>
            </div>
            <div className="text-center">
              <div className="text-2xl font-bold text-red-600">
                {mockEventBindings.reduce((sum, b) => sum + b.failureCount, 0)}
              </div>
              <div className="text-sm text-muted-foreground">Total Failures</div>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
};

export default EventBinding;
