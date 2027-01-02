import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatCount, formatDuration, formatElapsed, formatExactCurrency, formatTimeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Catalogue } from "@/services/automationService";
import { aboutAgent, lookOf, numbersOf, percent, runsWhen, savedAgent, whereToFind, type Agent } from "./agentLook";

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <div>
    <h4 className="mb-1 font-medium text-foreground">{title}</h4>
    {children}
  </div>
);

const Figure = ({ label, value, color }: { label: string; value: string; color: string }) => (
  <div className="rounded-lg bg-surface p-3">
    <p className="text-sm text-muted-foreground">{label}</p>
    <p className={cn("text-lg font-semibold", color)}>{value}</p>
  </div>
);

const Average = ({ label, value, color }: { label: string; value: string; color: string }) => (
  <div>
    <p className="text-sm text-muted-foreground">{label}</p>
    <p className={cn("text-lg font-semibold", color)}>{value}</p>
  </div>
);

const oneDecimal = (value: number) => (Math.round(value * 10) / 10).toLocaleString();

interface AgentDetailsDialogProps {
  agent: Agent;
  catalogue: Catalogue;
  moduleName: string;
  onClose: () => void;
}

/** What an agent does, and how it did in the last 30 days. */
export const AgentDetailsDialog = ({ agent, catalogue, moduleName, onClose }: AgentDetailsDialogProps) => {
  const { icon: Icon, color } = lookOf(agent);
  const numbers = numbersOf(agent);
  const { savedCost, trend } = numbers;
  const saved = savedAgent(agent);
  const usedBy = saved?.used_by ?? [];
  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <span className={cn("rounded-lg p-2", color)}>
              <Icon className="h-5 w-5 text-white" aria-hidden />
            </span>
            {agent.name}
          </DialogTitle>
          <DialogDescription>How the agent works and how it has been doing in the last 30 days.</DialogDescription>
        </DialogHeader>
        <div className="space-y-6">
          <Section title="Description">
            <p className="text-muted-foreground">{aboutAgent(agent)}</p>
          </Section>
          <Section title="When It Runs">
            <p className="text-muted-foreground">
              {saved?.is_active ? `${runsWhen(catalogue, saved)}. ` : "It is off. "}
              {whereToFind(catalogue, agent)}
            </p>
          </Section>
          <div className="grid gap-6 sm:grid-cols-2">
            <Section title="Performance Metrics">
              <div className="space-y-3">
                <Figure label="Tasks Processed" value={numbers.tasks.toLocaleString()} color="text-blue-600" />
                <Figure label="Success Rate" value={percent(numbers.successRate)} color="text-green-600" />
                <Figure
                  label="Avg Response Time"
                  value={formatElapsed(numbers.averageMs) ?? "–"}
                  color="text-purple-600"
                />
                <Figure label="Error Rate" value={percent(numbers.errorRate)} color="text-red-600" />
              </div>
            </Section>
            <Section title="Usage & Impact">
              <div className="space-y-3">
                <Figure
                  label="Last Used"
                  value={numbers.lastUsed ? formatTimeAgo(numbers.lastUsed) : "Never"}
                  color="text-foreground"
                />
                <Figure
                  label="Time Saved (estimate)"
                  value={formatDuration(Math.round(numbers.savedMinutes))}
                  color="text-indigo-600"
                />
                <Figure
                  label="AI Cost"
                  value={numbers.aiCost === 0 && numbers.withoutCost > 0 ? "–" : formatExactCurrency(numbers.aiCost)}
                  color="text-red-600"
                />
                <Figure
                  label="Cost Savings (after AI cost)"
                  value={savedCost === null ? "–" : formatExactCurrency(savedCost)}
                  color="text-green-600"
                />
              </div>
            </Section>
          </div>
          <p className="text-xs text-muted-foreground">
            The AI cost is what the AI provider charges by its price list for the text that the agent read and wrote.
            Previews in the editor aren't counted.
            {numbers.withoutCost > 0 &&
              ` It leaves out ${formatCount(numbers.withoutCost, "task")} whose cost isn't known.`}
            {savedCost === null && " To see what you save, set your cost per hour at the top of the page."}
          </p>
          <Section title="Module">
            <p className="text-muted-foreground">{moduleName}</p>
          </Section>
          <Section title="Capabilities">
            <div className="flex flex-wrap gap-2">
              {(agent.content.answers ?? []).map(({ key, label }) => (
                <Badge key={key} variant="outline">
                  {label}
                </Badge>
              ))}
            </div>
          </Section>
          <Section title="Used By">
            <p className="text-muted-foreground">{usedBy.join(", ") || "Not used yet"}</p>
          </Section>
          <Section title="Usage Trends">
            <div className="mt-2 grid grid-cols-3 gap-4 rounded-lg bg-surface p-4 text-center">
              <Average label="Daily Avg" value={oneDecimal(numbers.perDay)} color="text-blue-600" />
              <Average label="Weekly Avg" value={oneDecimal(numbers.perDay * 7)} color="text-green-600" />
              <Average
                label="15-Day Trend"
                value={trend === null ? "–" : `${trend > 0 ? "+" : ""}${Math.round(trend)}%`}
                color="text-purple-600"
              />
            </div>
          </Section>
        </div>
      </DialogContent>
    </Dialog>
  );
};
