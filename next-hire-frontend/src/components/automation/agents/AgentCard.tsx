import { Eye, MousePointerClick, Settings, Zap } from "lucide-react";
import { IconButton } from "@/components/shared/IconButton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { formatElapsed, formatExactCurrency } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Catalogue } from "@/services/automationService";
import { aboutAgent, lookOf, numbersOf, percent, runsWhen, savedAgent, startsByItself, type Agent } from "./agentLook";

const TILES = {
  blue: ["from-blue-100 via-blue-200 to-blue-300 border-blue-300/60", "text-blue-800", "text-blue-900"],
  green: ["from-green-100 via-green-200 to-green-300 border-green-300/60", "text-green-800", "text-green-900"],
  purple: ["from-purple-100 via-purple-200 to-purple-300 border-purple-300/60", "text-purple-800", "text-purple-900"],
  orange: ["from-orange-100 via-orange-200 to-orange-300 border-orange-300/60", "text-orange-800", "text-orange-900"],
};

const Tile = ({ label, value, tone }: { label: string; value: string; tone: keyof typeof TILES }) => {
  const [box, small, large] = TILES[tone];
  return (
    <div className={cn("rounded-xl border bg-gradient-to-br p-4 shadow-md", box)}>
      <p className={cn("text-xs font-semibold uppercase tracking-wide", small)}>{label}</p>
      <p className={cn("text-lg font-semibold", large)}>{value}</p>
    </div>
  );
};

interface AgentCardProps {
  agent: Agent;
  catalogue: Catalogue;
  /** Such as "Candidates". */
  moduleName: string;
  busy: boolean;
  onSwitch: () => void;
  onView: () => void;
  onConfigure: () => void;
  /** Chooses when it runs. */
  onStart: () => void;
}

/** One AI agent with how it is doing. */
export const AgentCard = ({
  agent,
  catalogue,
  moduleName,
  busy,
  onSwitch,
  onView,
  onConfigure,
  onStart,
}: AgentCardProps) => {
  const { icon: Icon, color } = lookOf(agent);
  const { tasks, successRate, averageMs, savedCost } = numbersOf(agent);
  const saved = savedAgent(agent);
  const isActive = !!saved?.is_active;
  const isStarted = !!saved && startsByItself(saved);
  const StartIcon = isStarted ? Zap : MousePointerClick;
  return (
    <Card className="flex flex-col border border-border/30 bg-gradient-to-br from-white via-gray-50/30 to-blue-50/40 backdrop-blur-sm transition-all duration-500 hover:scale-105 hover:border-primary/40 hover:shadow-2xl">
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-3">
            <div className={cn("rounded-lg p-2", color)}>
              <Icon className="h-5 w-5 text-white" aria-hidden />
            </div>
            <div className="min-w-0">
              <CardTitle className="[overflow-wrap:anywhere]">{agent.name}</CardTitle>
              <p className="text-sm text-muted-foreground">{moduleName}</p>
            </div>
          </div>
          <Switch aria-label={`Turn on ${agent.name}`} checked={isActive} disabled={busy} onCheckedChange={onSwitch} />
        </div>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col">
        <p className="mb-4 line-clamp-3 flex-1 text-sm text-muted-foreground">{aboutAgent(agent)}</p>
        <div className="mb-4 grid grid-cols-2 gap-4">
          <Tile label="Tasks Processed" value={tasks.toLocaleString()} tone="blue" />
          <Tile label="Success Rate" value={percent(successRate)} tone="green" />
          <Tile label="Avg Response" value={formatElapsed(averageMs) ?? "–"} tone="purple" />
          <Tile label="Cost Savings" value={savedCost === null ? "–" : formatExactCurrency(savedCost)} tone="orange" />
        </div>
        {saved?.is_active && (
          <div className="mb-4 flex items-start gap-2 text-sm">
            <StartIcon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
            <p className="min-w-0 [overflow-wrap:anywhere]">
              {runsWhen(catalogue, saved)}
              {!isStarted && (
                <Button variant="link" size="sm" className="mt-1 block h-auto p-0" onClick={onStart}>
                  Let It Start by Itself
                </Button>
              )}
            </p>
          </div>
        )}
        <div className="flex items-center justify-between">
          <Badge variant={isActive ? "default" : "secondary"}>{isActive ? "Active" : "Inactive"}</Badge>
          <div className="flex items-center gap-2">
            <IconButton label="View" icon={Eye} variant="outline" onClick={onView} />
            <IconButton label="Configure Agent" icon={Settings} variant="outline" size="icon" onClick={onConfigure} />
          </div>
        </div>
      </CardContent>
    </Card>
  );
};
