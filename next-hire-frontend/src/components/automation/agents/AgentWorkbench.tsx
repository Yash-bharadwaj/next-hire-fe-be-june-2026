import { useState } from "react";
import { Plus } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { ALL, FilterSelect } from "@/components/shared/FilterBar";
import { PageHeader } from "@/components/shared/PageHeader";
import { SearchInput } from "@/components/shared/SearchInput";
import { EmptyState } from "@/components/shared/States";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useAction } from "@/hooks/useAction";
import { templateService } from "@/services/templateService";
import { AiIsOff } from "../AiIsOff";
import type { OverviewProps } from "../TemplatesPage";
import { AgentCard } from "./AgentCard";
import { AgentDetailsDialog } from "./AgentDetailsDialog";
import { AgentDialog } from "./AgentDialog";
import { aboutAgent, areaOf, runsWhen, savedAgent, startsByItself, type Agent } from "./agentLook";
import { AreaCards } from "./AreaCards";
import { HourlyCost } from "./HourlyCost";
import { StartDialog } from "./StartDialog";

/** The parts of the business that have a card even without agents. */
const ALWAYS_SHOWN = 6;

/** What is open on top of the page. An agent is left out while a new one is made. */
type Open = { what: "details" | "start"; agent: Agent } | { what: "form"; agent?: Agent };

/** All AI agents: the person's own, and the ready-made ones that they can turn on. */
export const AgentWorkbench = ({
  title,
  description,
  catalogue,
  templates,
  starters,
  hourlyCost,
  onChanged,
}: OverviewProps) => {
  const [area, setArea] = useState(ALL);
  const [search, setSearch] = useState("");
  // An event that belongs to an agent leads to its settings.
  const [params, setParams] = useSearchParams();
  const wanted = templates.find(({ id }) => id === params.get("agent"));
  const [open, setOpen] = useState<Open | undefined>(wanted && { what: "form", agent: wanted });
  const { busy, runAndConfirm } = useAction();

  // A ready-made one keeps its place when it is turned on.
  const readyMade = starters.filter(({ kind }) => kind === "agent");
  const names = new Set(readyMade.map(({ name }) => name));
  const agents: Agent[] = [
    ...templates.filter(({ name }) => !names.has(name)),
    ...readyMade.flatMap((starter): Agent[] => {
      const own = templates.filter(({ name }) => name === starter.name);
      return own.length ? own : [starter];
    }),
  ];
  const nameOfArea = (agent: Agent) => areaOf(catalogue, agent)?.label ?? "";
  const areas = catalogue.choices.agent_areas.map(({ key, label }) => ({
    key,
    name: label,
    agents: agents.filter((agent) => areaOf(catalogue, agent)?.key === key),
  }));
  const words = search.trim().toLowerCase();
  const shown = agents.filter(
    (agent) =>
      (area === ALL || areaOf(catalogue, agent)?.key === area) &&
      `${agent.name} ${aboutAgent(agent)}`.toLowerCase().includes(words),
  );

  const close = () => {
    setOpen(undefined);
    if (!params.has("agent")) return;
    params.delete("agent");
    setParams(params, { replace: true });
  };

  const handleSwitch = async (agent: Agent) => {
    const saved = savedAgent(agent);
    // One that nothing starts yet asks for that first, or it would be on and do nothing.
    if (!saved || (!saved.is_active && !startsByItself(saved))) {
      setOpen({ what: "start", agent });
      return;
    }
    const messages = {
      success: saved.is_active ? `${agent.name} is off` : `${agent.name} is on. ${runsWhen(catalogue, saved)}.`,
      failure: "Couldn't switch the agent",
    };
    const turn = () => templateService.switch(saved.id, !saved.is_active);
    if (await runAndConfirm(turn, messages)) await onChanged();
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title={title}
        description={description}
        actions={<HourlyCost cost={hourlyCost} onSaved={onChanged} />}
      />
      {!catalogue.can_use_ai && <AiIsOff />}
      <AreaCards areas={areas.filter((one, index) => index < ALWAYS_SHOWN || one.agents.length > 0)} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-4">
          <Label className="text-foreground/80">Filter by Module</Label>
          <FilterSelect
            label="Module"
            allLabel="All Modules"
            value={area}
            onChange={setArea}
            options={areas.map(({ key, name }) => ({ value: key, label: name }))}
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <SearchInput value={search} onChange={setSearch} placeholder="Search agents..." className="w-64" />
          <Button onClick={() => setOpen({ what: "form" })}>
            <Plus />
            Add AI Agent
          </Button>
        </div>
      </div>

      {shown.length ? (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {shown.map((agent) => (
            <AgentCard
              key={savedAgent(agent)?.id ?? agent.name}
              agent={agent}
              catalogue={catalogue}
              moduleName={nameOfArea(agent)}
              busy={busy}
              onSwitch={() => handleSwitch(agent)}
              onView={() => setOpen({ what: "details", agent })}
              onConfigure={() => setOpen({ what: "form", agent })}
              onStart={() => setOpen({ what: "start", agent })}
            />
          ))}
        </div>
      ) : (
        <EmptyState title="No agents found" />
      )}

      {open?.what === "details" && (
        <AgentDetailsDialog
          agent={open.agent}
          catalogue={catalogue}
          moduleName={nameOfArea(open.agent)}
          onClose={close}
        />
      )}
      {open?.what === "start" && (
        <StartDialog agent={open.agent} catalogue={catalogue} onSaved={onChanged} onClose={close} />
      )}
      {open?.what === "form" && (
        <AgentDialog agent={open.agent} catalogue={catalogue} onSaved={onChanged} onClose={close} />
      )}
    </div>
  );
};
