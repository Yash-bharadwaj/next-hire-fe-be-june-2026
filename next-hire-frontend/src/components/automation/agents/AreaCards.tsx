import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatCurrency } from "@/lib/format";
import { cn } from "@/lib/utils";
import { numbersOf, percent, savedAgent, type Agent } from "./agentLook";

const COLORS = [
  ["from-blue-200 via-blue-300 to-blue-400 shadow-blue-200/50", "text-blue-900"],
  ["from-green-200 via-green-300 to-green-400 shadow-green-200/50", "text-green-900"],
  ["from-purple-200 via-purple-300 to-purple-400 shadow-purple-200/50", "text-purple-900"],
  ["from-orange-200 via-orange-300 to-orange-400 shadow-orange-200/50", "text-orange-900"],
  ["from-pink-200 via-pink-300 to-pink-400 shadow-pink-200/50", "text-pink-900"],
  ["from-cyan-200 via-cyan-300 to-cyan-400 shadow-cyan-200/50", "text-cyan-900"],
];

const sumOf = (values: number[]) => values.reduce((sum, value) => sum + value, 0);

/** The agents of one part of the business taken together. */
const totalsOf = (agents: Agent[]) => {
  const numbers = agents.map(numbersOf);
  const tasks = sumOf(numbers.map((one) => one.tasks));
  const savings = sumOf(numbers.map(({ savedCost }) => savedCost ?? 0));
  // Without a cost for an hour, what an agent saved is not known.
  const isKnown = savings > 0 || numbers.every(({ savedCost }) => savedCost !== null);
  return {
    active: agents.filter((agent) => savedAgent(agent)?.is_active).length,
    tasks: tasks.toLocaleString(),
    successRate: percent(tasks ? (sumOf(numbers.map(({ done }) => done)) / tasks) * 100 : null),
    savings: isKnown ? formatCurrency(savings) : "–",
  };
};

interface AreaCardsProps {
  areas: { key: string; name: string; agents: Agent[] }[];
}

/** A coloured card for each part of the business, with how its agents did. */
export const AreaCards = ({ areas }: AreaCardsProps) => (
  <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
    {areas.map(({ key, name, agents }, index) => {
      const [box, text] = COLORS[index % COLORS.length];
      const { active, tasks, successRate, savings } = totalsOf(agents);
      const rows = [
        ["Total Tasks", tasks],
        ["Avg Success Rate", successRate],
        ["Cost Savings", savings],
      ];
      return (
        <Card
          key={key}
          className={cn(
            "transform border-0 bg-gradient-to-br shadow-lg transition-all duration-500 hover:scale-110 hover:shadow-2xl",
            box,
            text,
          )}
        >
          <CardHeader className="pb-3">
            <CardTitle className={cn("flex items-center justify-between text-lg font-bold", text)}>
              {name}
              <Badge className="border-white/50 bg-white/40 text-foreground hover:bg-white/60">
                {active}/{agents.length} Active
              </Badge>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="space-y-3">
              {rows.map(([label, value]) => (
                <div key={label} className="flex justify-between">
                  <dt className="font-medium opacity-80">{label}</dt>
                  <dd className="font-bold">{value}</dd>
                </div>
              ))}
            </dl>
          </CardContent>
        </Card>
      );
    })}
  </div>
);
