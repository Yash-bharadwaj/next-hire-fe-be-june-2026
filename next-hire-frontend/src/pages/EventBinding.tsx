import { useScrollToTop } from "@/hooks/useScrollToTop";
import { Clock, Plus, Power, TriangleAlert, Workflow } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { AutomationEditor } from "@/components/automation/AutomationEditor";
import { AutomationList } from "@/components/automation/AutomationList";
import { ConnectionsCard } from "@/components/automation/ConnectionsCard";
import { IdeasCard } from "@/components/automation/IdeasCard";
import { SharedCard } from "@/components/automation/SharedCard";
import { PageHeader } from "@/components/shared/PageHeader";
import { RemovableChip } from "@/components/shared/RemovableChip";
import { SectionCard } from "@/components/shared/SectionCard";
import { StatCardGrid } from "@/components/shared/StatCard";
import { EmptyState, ErrorState } from "@/components/shared/States";
import { RowsSkeleton } from "@/components/Skeletons";
import { Button } from "@/components/ui/button";
import { useAutomations, useCatalogue, useConnections } from "@/hooks/useAutomations";
import { useUrlFilters } from "@/hooks/useUrlFilters";
import { automationUrls, savedText, unusedIdeas } from "@/lib/automations";
import type { Automation, AutomationResults } from "@/services/automationService";

const NONE: Automation[] = [];

/** `state=on` shows only what is switched on, for the number on a person's page. */
const DEFAULT_FILTERS = { state: "" };

const Bindings = () => {
  const automations = useAutomations();
  const catalogue = useCatalogue();
  const connections = useConnections();
  const parts = [automations, catalogue, connections];
  const failed = parts.find(({ missing }) => missing);
  const list = automations.data ?? NONE;
  const { filters, setFilters, clearFilters } = useUrlFilters(DEFAULT_FILTERS);
  const isOnlyOn = filters.state === "on";
  const active = list.filter((one) => one.is_active);
  const sumOf = (name: keyof AutomationResults) => list.reduce((sum, { results }) => sum + results[name], 0);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Event Binding"
        description="When something happens, let the app do the follow-up by itself"
        badges={isOnlyOn && <RemovableChip label="Switched On" onRemove={clearFilters} />}
        actions={
          <Button asChild>
            <Link to={automationUrls.create()}>
              <Plus />
              Create Event
            </Link>
          </Button>
        }
      />
      <StatCardGrid
        loading={automations.loading}
        missing={automations.missing}
        activeId={filters.state}
        cards={[
          {
            title: "Active",
            id: "on",
            value: active.length,
            hint: `of ${list.length}`,
            icon: Power,
            tone: "green",
            onClick: () => setFilters({ state: isOnlyOn ? "" : "on" }),
          },
          {
            title: "Runs, 30 Days",
            value: sumOf("ran"),
            icon: Workflow,
            tone: "blue",
            to: automationUrls.view("events"),
          },
          {
            title: "Time Saved, 30 Days",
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
        <SectionCard title="All Events">
          <RowsSkeleton label="Loading events" />
        </SectionCard>
      ) : list.length ? (
        <AutomationList
          automations={isOnlyOn ? active : list}
          catalogue={catalogue.data}
          connections={connections.data}
          onChanged={automations.refresh}
        />
      ) : (
        <SectionCard title="All Events">
          <EmptyState
            compact
            icon={Workflow}
            title="Let the app do something by itself"
            description="Start with a suggestion below, or create your own."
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
  useScrollToTop(id);
  if (!id) return <Bindings />;
  const from = { event: params.get("event") ?? undefined, idea: params.get("idea") ?? undefined };
  return <AutomationEditor key={params.toString()} id={id} from={from} />;
};

export default EventBinding;
