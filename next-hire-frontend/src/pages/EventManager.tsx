import { useState } from "react";
import { Plus } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { EventDetail } from "@/components/automation/EventDetail";
import { EventDialog } from "@/components/automation/EventDialog";
import { EventsView } from "@/components/automation/EventsView";
import { EventTypesView } from "@/components/automation/EventTypesView";
import { OutputDetail } from "@/components/automation/OutputDetail";
import { OutputsView } from "@/components/automation/OutputsView";
import { QueueView } from "@/components/automation/QueueView";
import { REFRESH_EVERY, RefreshToggle } from "@/components/automation/RefreshToggle";
import { RunDetail } from "@/components/automation/RunDetail";
import { Simulator } from "@/components/automation/Simulator";
import { PageHeader } from "@/components/shared/PageHeader";
import { ErrorState } from "@/components/shared/States";
import { TableSkeleton } from "@/components/Skeletons";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useCatalogue } from "@/hooks/useAutomations";
import { automationUrls, MANAGER_VIEWS, type ManagerView } from "@/lib/automations";

const VIEWS: Record<ManagerView, { label: string; description: string; refreshes?: boolean }> = {
  events: { label: "Events", description: "Everything that happened, and what it led to", refreshes: true },
  outputs: { label: "Outputs", description: "Everything your event bindings sent or made", refreshes: true },
  queue: { label: "Job queue", description: "What still waits for its time", refreshes: true },
  simulator: { label: "Simulator", description: "See what an event would do, before anything is sent" },
  types: { label: "Event types", description: "What can start an event binding. Add your own if one is missing." },
};

const Overview = () => {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const view = MANAGER_VIEWS.find((known) => known === params.get("view")) ?? "events";
  const { data: catalogue, missing, error, refresh } = useCatalogue();
  const [adding, setAdding] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(true);
  const { description, refreshes } = VIEWS[view];
  const refreshEvery = isRefreshing && REFRESH_EVERY;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Event Manager"
        description={description}
        actions={
          <>
            {refreshes && <RefreshToggle isOn={isRefreshing} onChange={setIsRefreshing} />}
            {view === "types" && (
              <Button disabled={!catalogue} onClick={() => setAdding(true)}>
                <Plus />
                Add event
              </Button>
            )}
          </>
        }
      />
      <Tabs value={view} onValueChange={(next) => navigate(automationUrls.view(next as ManagerView))}>
        <TabsList>
          {MANAGER_VIEWS.map((known) => (
            <TabsTrigger key={known} value={known}>
              {VIEWS[known].label}
            </TabsTrigger>
          ))}
        </TabsList>
        {missing ? (
          <ErrorState message={error} onRetry={refresh} />
        ) : !catalogue ? (
          <TableSkeleton label="Loading events" className="mt-4" />
        ) : (
          <>
            <TabsContent value="events">
              <EventsView catalogue={catalogue} refreshEvery={refreshEvery} />
            </TabsContent>
            <TabsContent value="outputs">
              <OutputsView refreshEvery={refreshEvery} />
            </TabsContent>
            <TabsContent value="queue">
              <QueueView refreshEvery={refreshEvery} />
            </TabsContent>
            <TabsContent value="simulator">
              <Simulator catalogue={catalogue} />
            </TabsContent>
            <TabsContent value="types">
              <EventTypesView catalogue={catalogue} onChanged={refresh} />
            </TabsContent>
          </>
        )}
      </Tabs>
      {adding && catalogue && (
        <EventDialog
          catalogue={catalogue}
          onClose={() => setAdding(false)}
          onSaved={() => {
            setAdding(false);
            refresh();
          }}
        />
      )}
    </div>
  );
};

/** Settings > Extensibility > Event Manager: the lists, or one event, output or run. */
const EventManager = () => {
  const [params] = useSearchParams();
  const [event, output, run] = ["event", "output", "run"].map((name) => params.get(name));
  if (event) return <EventDetail key={event} id={event} />;
  if (output) return <OutputDetail key={output} id={output} />;
  return run ? <RunDetail key={run} id={run} /> : <Overview />;
};

export default EventManager;
