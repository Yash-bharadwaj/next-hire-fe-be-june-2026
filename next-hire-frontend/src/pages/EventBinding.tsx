import { Clock, Plus, Power, TriangleAlert, Workflow } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { AutomationEditor } from "@/components/automation/AutomationEditor";
import { AutomationList } from "@/components/automation/AutomationList";
import { ConnectionsCard } from "@/components/automation/ConnectionsCard";
import { IdeasCard } from "@/components/automation/IdeasCard";
import { SharedCard } from "@/components/automation/SharedCard";
import { PageHeader } from "@/components/shared/PageHeader";
import { SectionCard } from "@/components/shared/SectionCard";
import { StatCardGrid } from "@/components/shared/StatCard";
import { EmptyState, ErrorState } from "@/components/shared/States";
import { RowsSkeleton } from "@/components/Skeletons";
import { Button } from "@/components/ui/button";
import { useAutomations, useCatalogue, useConnections } from "@/hooks/useAutomations";
import { automationUrls, savedText, unusedIdeas } from "@/lib/automations";
import type { Automation, AutomationResults } from "@/services/automationService";

const NONE: Automation[] = [];

const Bindings = () => {
  const automations = useAutomations();
  const catalogue = useCatalogue();
  const connections = useConnections();
  const parts = [automations, catalogue, connections];
  const failed = parts.find(({ missing }) => missing);
  const list = automations.data ?? NONE;
  const sumOf = (name: keyof AutomationResults) => list.reduce((sum, { results }) => sum + results[name], 0);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Event Binding"
        description="When something happens, let the app do the follow-up by itself"
        actions={
          <Button asChild>
            <Link to={automationUrls.create()}>
              <Plus />
              New event binding
            </Link>
          </Button>
        }
      />
      <StatCardGrid
        loading={automations.loading}
        missing={automations.missing}
        cards={[
          {
            title: "Turned on",
            value: list.filter((one) => one.is_active).length,
            hint: `of ${list.length}`,
            icon: Power,
            tone: "green",
          },
          {
            title: "Ran in the last 30 days",
            value: sumOf("ran"),
            icon: Workflow,
            tone: "blue",
            to: automationUrls.view("events"),
          },
          {
            title: "Work saved in the last 30 days",
            value: savedText(sumOf("saved_minutes")),
            hint: "our estimate",
            icon: Clock,
            tone: "emerald",
          },
          {
            title: "Failed",
            value: sumOf("failed"),
            icon: TriangleAlert,
            tone: "red",
            to: automationUrls.outputs({ status: "failed" }),
          },
        ]}
      />
      {failed ? (
        <ErrorState message={failed.error} onRetry={() => parts.forEach(({ refresh }) => refresh())} />
      ) : !automations.data || !catalogue.data || !connections.data ? (
        <SectionCard title="Event bindings">
          <RowsSkeleton label="Loading event bindings" />
        </SectionCard>
      ) : list.length ? (
        <AutomationList
          automations={list}
          catalogue={catalogue.data}
          connections={connections.data}
          onChanged={automations.refresh}
        />
      ) : (
        <SectionCard title="Event bindings">
          <EmptyState
            compact
            icon={Workflow}
            title="Let the app do something by itself"
            description="Start with a ready-made one below, or make your own."
          />
        </SectionCard>
      )}
      {automations.data && catalogue.data && (
        <>
          <SharedCard catalogue={catalogue.data} onTaken={automations.refresh} />
          <IdeasCard ideas={unusedIdeas(catalogue.data, list)} catalogue={catalogue.data} />
        </>
      )}
      <ConnectionsCard automations={list} />
    </div>
  );
};

/** Settings > Extensibility > Event Binding: the list of automations, or one of them. */
const EventBinding = () => {
  const [params] = useSearchParams();
  const id = params.get("automation");
  if (!id) return <Bindings />;
  const from = { event: params.get("event") ?? undefined, idea: params.get("idea") ?? undefined };
  return <AutomationEditor key={params.toString()} id={id} from={from} />;
};

export default EventBinding;
