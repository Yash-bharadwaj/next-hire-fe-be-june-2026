import {
  Activity,
  BarChart3,
  Bot,
  Brain,
  Calendar,
  FileText,
  Mail,
  Upload,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { Catalogue } from "@/services/automationService";
import type { Starter, Template } from "@/services/templateService";

/** One of the person's agents, or a ready-made one that they haven't turned on yet. */
export type Agent = Starter | Template;

/** The saved agent, or nothing for a ready-made one. */
export const savedAgent = (agent: Agent): Template | undefined => ("id" in agent ? agent : undefined);

interface Look {
  icon: LucideIcon;
  color: string;
}

const LOOKS: Record<string, Look> = {
  "data-processor": { icon: Upload, color: "bg-red-500" },
  "content-generator": { icon: FileText, color: "bg-blue-500" },
  analyzer: { icon: Brain, color: "bg-indigo-500" },
  scheduler: { icon: Calendar, color: "bg-purple-500" },
  communicator: { icon: Mail, color: "bg-orange-500" },
};

/** Where the part of the business says more than the type. */
const LOOKS_IN_AREA: Record<string, Look> = {
  "candidates analyzer": { icon: Users, color: "bg-green-500" },
  "communications analyzer": { icon: Activity, color: "bg-pink-500" },
  "reports content-generator": { icon: BarChart3, color: "bg-cyan-500" },
};

/** The part of the business that an agent helps with. An older one doesn't say, so it goes by what it reads. */
export const areaOf = ({ choices }: Catalogue, { content, module }: Agent) =>
  choices.agent_areas.find(({ key }) => key === content.area) ??
  choices.agent_areas.find((area) => area.module === module);

/** The icon of an agent, by the type of its work. */
export const lookOf = ({ content }: Agent): Look =>
  LOOKS_IN_AREA[`${content.area} ${content.type}`] ?? LOOKS[content.type ?? ""] ?? { icon: Bot, color: "bg-gray-500" };

export const aboutAgent = (agent: Agent): string =>
  agent.content.description || ("purpose" in agent ? agent.purpose : (agent.content.instructions ?? ""));

/** The pages on which an agent can be asked, by the kind of record that it reads. */
const PAGES: Record<string, string> = {
  job: "in the Overview of a job",
  candidate: "in the Overview of a candidate",
  submission: "in the Overview of a submission",
  interview: "in the Overview of an interview",
  placement: "in the Overview of a placement",
  client: "in the Overview of a business partner",
  ticket: "in a ticket",
};

/** Where an agent works once it is on. */
export const whereToFind = ({ module, content }: Agent): string => {
  if (content.shown_in) return "Its answers are in What's New of a business partner.";
  const page = PAGES[module];
  return page ? `Run it ${page}, or let an event start it.` : "An event can start it.";
};

/** What an agent did in the last 30 days. Zeros for one that never worked. */
export const numbersOf = (agent: Agent) => {
  const results = savedAgent(agent)?.results;
  const { done = 0, failed = 0, by_day = [] } = results ?? {};
  const tasks = done + failed;
  const aiCost = results?.ai_cost ?? 0;
  // Nothing done saves nothing, whatever an hour costs.
  const savedCost = done ? (results?.saved_cost ?? null) : 0;
  const half = Math.floor(by_day.length / 2);
  const sumOf = (days: number[]) => days.reduce((sum, count) => sum + count, 0);
  const [before, lately] = [sumOf(by_day.slice(0, half)), sumOf(by_day.slice(half))];
  return {
    tasks,
    done,
    successRate: tasks ? (done / tasks) * 100 : null,
    errorRate: tasks ? (failed / tasks) * 100 : null,
    averageMs: results?.average_ms ?? null,
    lastUsed: results?.last_used ?? null,
    savedMinutes: results?.saved_minutes ?? 0,
    aiCost,
    /** Tasks whose AI cost isn't known. */
    withoutCost: results?.without_cost ?? 0,
    /** After what the AI cost. Unknown until the person says what an hour costs. */
    savedCost: savedCost === null ? null : savedCost - aiCost,
    perDay: by_day.length ? tasks / by_day.length : 0,
    /** The newer half of the days against the older half. Nothing to compare with: null. */
    trend: before ? ((lately - before) / before) * 100 : null,
  };
};

/** "94.2%", or a dash while there is nothing to count. */
export const percent = (value: number | null) => (value === null ? "–" : `${Math.round(value * 10) / 10}%`);
