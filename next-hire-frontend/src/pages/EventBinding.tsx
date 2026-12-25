import { CheckCircle, Plus, Power, TriangleAlert, Workflow } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { AutomationEditor } from "@/components/automation/AutomationEditor";
import { AutomationList } from "@/components/automation/AutomationList";
import { ConnectionsCard } from "@/components/automation/ConnectionsCard";
import { PageHeader } from "@/components/shared/PageHeader";
import { SectionCard } from "@/components/shared/SectionCard";
import { StatCardGrid } from "@/components/shared/StatCard";
import { EmptyState, ErrorState } from "@/components/shared/States";
import { RowsSkeleton } from "@/components/Skeletons";
import { Button } from "@/components/ui/button";
import { useAutomations, useCatalogue, useConnections, useRunStats } from "@/hooks/useAutomations";
import { automationUrls, findEvent } from "@/lib/automations";
import type { Automation, Catalogue } from "@/services/automationService";

/** Where many people start. */
const FIRST_IDEAS = ["interview.time", "submission.waiting", "submission.created", "submission.hired", "job.quiet"];

const NoAutomations = ({ catalogue }: { catalogue: Catalogue }) => (
  <SectionCard title="Automations">
    <EmptyState
      icon={Workflow}
      title="Let the app do something by itself"
      description="Pick an event to start with. You choose the conditions and what has to happen on the next page."
      action={FIRST_IDEAS.map((type) => (
        <Button key={type} asChild variant="outline" size="sm">
          <Link to={automationUrls.create(type)}>{findEvent(catalogue, type)?.label}</Link>
        </Button>
      ))}
    />
  </SectionCard>
);

const NONE: Automation[] = [];

const Bindings = () => {
  const automations = useAutomations();
  const catalogue = useCatalogue();
  const connections = useConnections();
  const { data: stats, loading: statsLoading, missing: noStats } = useRunStats();
  const parts = [automations, catalogue, connections];
  const failed = parts.find(({ missing }) => missing);
  const list = automations.data ?? NONE;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Event Binding"
        description="When something happens, let the app do the follow-up by itself"
        actions={
          <Button asChild>
            <Link to={automationUrls.create()}>
              <Plus />
              New automation
            </Link>
          </Button>
        }
      />
      <StatCardGrid
        loading={automations.loading || statsLoading}
        missing={automations.missing || noStats}
        cards={[
          { title: "Automations", value: list.length, icon: Workflow, tone: "blue" },
          { title: "Turned on", value: list.filter((one) => one.is_active).length, icon: Power, tone: "green" },
          {
            title: "Done",
            value: stats?.done,
            icon: CheckCircle,
            tone: "emerald",
            to: automationUrls.activity(undefined, "done"),
          },
          {
            title: "Failed",
            value: stats?.failed,
            icon: TriangleAlert,
            tone: "red",
            to: automationUrls.activity(undefined, "failed"),
          },
        ]}
      />
      {failed ? (
        <ErrorState message={failed.error} onRetry={() => parts.forEach(({ refresh }) => refresh())} />
      ) : !automations.data || !catalogue.data || !connections.data ? (
        <SectionCard title="Automations">
          <RowsSkeleton label="Loading automations" />
        </SectionCard>
      ) : list.length ? (
        <AutomationList
          automations={list}
          catalogue={catalogue.data}
          connections={connections.data}
          onChanged={automations.refresh}
        />
      ) : (
        <NoAutomations catalogue={catalogue.data} />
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
  return <AutomationEditor key={id} id={id} startEvent={params.get("event") ?? undefined} />;
};

export default EventBinding;
