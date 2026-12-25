import { useState } from "react";
import { Plus } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ActivityView } from "@/components/automation/ActivityView";
import { EventDialog } from "@/components/automation/EventDialog";
import { EventsView } from "@/components/automation/EventsView";
import { RunDetail } from "@/components/automation/RunDetail";
import { PageHeader } from "@/components/shared/PageHeader";
import { ErrorState } from "@/components/shared/States";
import { TableSkeleton } from "@/components/Skeletons";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useCatalogue } from "@/hooks/useAutomations";
import { automationUrls } from "@/lib/automations";

const EventOverview = () => {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const view = params.get("view") === "activity" ? "activity" : "events";
  const { data: catalogue, missing, error, refresh } = useCatalogue();
  const [adding, setAdding] = useState(false);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Event Manager"
        description="What can start an automation, and what happened each time one ran"
        actions={
          <Button disabled={!catalogue} onClick={() => setAdding(true)}>
            <Plus />
            Add event
          </Button>
        }
      />
      <Tabs
        value={view}
        onValueChange={(next) => navigate(next === "activity" ? automationUrls.activity() : automationUrls.events)}
      >
        <TabsList>
          <TabsTrigger value="events">Events</TabsTrigger>
          <TabsTrigger value="activity">Activity</TabsTrigger>
        </TabsList>
        {missing ? (
          <ErrorState message={error} onRetry={refresh} />
        ) : !catalogue ? (
          <TableSkeleton label="Loading events" className="mt-4" />
        ) : (
          <>
            <TabsContent value="events">
              <EventsView catalogue={catalogue} onChanged={refresh} />
            </TabsContent>
            <TabsContent value="activity">
              <ActivityView catalogue={catalogue} />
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
            navigate(automationUrls.events);
          }}
        />
      )}
    </div>
  );
};

/** Settings > Extensibility > Event Manager: the events and the activity, or one run of an automation. */
const EventManager = () => {
  const [params] = useSearchParams();
  const run = params.get("run");
  return run ? <RunDetail key={run} id={run} /> : <EventOverview />;
};

export default EventManager;
