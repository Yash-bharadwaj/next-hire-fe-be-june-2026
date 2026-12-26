import { useMemo, useState } from "react";
import { Coins, MessageSquareText, TriangleAlert, WholeWord } from "lucide-react";
import { TableSkeleton } from "@/components/Skeletons";
import { MonthlyTrendChart } from "@/components/charts";
import { OptionSelect } from "@/components/shared/OptionSelect";
import { SectionCard } from "@/components/shared/SectionCard";
import { SimpleTable, type SimpleColumn } from "@/components/shared/SimpleTable";
import { StatCardGrid } from "@/components/shared/StatCard";
import { EmptyState, ErrorState } from "@/components/shared/States";
import { useAiUsage } from "@/hooks/useAi";
import { formatTokens, usageMonths } from "@/lib/ai";
import { formatExactCurrency } from "@/lib/format";
import type { AiSum, AiUsage } from "@/services/aiService";

type NamedSum = AiSum & { name: string };

const columnsFor = (header: string): SimpleColumn<NamedSum>[] => [
  { header, cell: ({ name }) => <span className="font-medium">{name}</span> },
  {
    header: "Questions",
    align: "right",
    hideOnPhone: true,
    cell: ({ questions }) => questions.toLocaleString("en-US"),
  },
  { header: "Tokens", align: "right", cell: ({ tokens }) => formatTokens(tokens) },
  { header: "Cost", align: "right", cell: ({ cost }) => formatExactCurrency(cost) },
];

const GROUPS: {
  title: string;
  header: string;
  tone: "green" | "blue" | "purple";
  of: (usage: AiUsage) => NamedSum[];
}[] = [
  { title: "By Use", header: "Used For", tone: "green", of: ({ features }) => features },
  { title: "By Model", header: "Model", tone: "blue", of: ({ models }) => models },
  { title: "By User", header: "User", tone: "purple", of: ({ people }) => people },
];

/** Every day of a month, also those on which nothing was used. */
const everyDay = ({ month, days }: AiUsage) => {
  const [year, number] = month.split("-").map(Number);
  const count = new Date(year, number, 0).getDate();
  return Array.from({ length: count }, (_, index) => {
    const day = String(index + 1);
    const sum = days.find(({ key }) => key === `${month}-${day.padStart(2, "0")}`);
    return { day, cost: Number((sum?.cost ?? 0).toFixed(4)) };
  });
};

/** What the company's AI was used for in a month, by whom, and what that cost. */
export const UsageView = () => {
  const months = useMemo(() => usageMonths(), []);
  const [month, setMonth] = useState(months[0].value);
  const { data: usage, loading, missing, error, refresh } = useAiUsage(month);
  const total = usage?.total;

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <OptionSelect value={month} onChange={setMonth} options={months} className="w-52" aria-label="Month" />
      </div>
      <StatCardGrid
        loading={loading}
        missing={missing}
        cards={[
          { title: "Cost", value: formatExactCurrency(total?.cost ?? 0), icon: Coins, tone: "green" },
          { title: "Tokens", value: formatTokens(total?.tokens ?? 0), icon: WholeWord, tone: "blue" },
          {
            title: "Questions",
            value: (total?.questions ?? 0).toLocaleString("en-US"),
            icon: MessageSquareText,
            tone: "purple",
          },
          {
            title: "Without an Answer",
            value: (total?.failed ?? 0).toLocaleString("en-US"),
            icon: TriangleAlert,
            tone: "orange",
          },
        ]}
      />
      {loading && <TableSkeleton label="Loading usage" />}
      {missing && <ErrorState title="Couldn't load what was used" message={error} onRetry={refresh} />}
      {usage && total?.questions === 0 && <EmptyState title="No AI was used in this month" />}
      {usage && !!total?.questions && (
        <>
          <SectionCard title="Cost per Day">
            <MonthlyTrendChart
              data={everyDay(usage)}
              period="day"
              dataKey="cost"
              label="Cost ($)"
              color="#16a34a"
              kind="bar"
            />
          </SectionCard>
          {GROUPS.map(({ title, header, tone, of }) => (
            <SectionCard key={title} title={title} tone={tone}>
              <SimpleTable columns={columnsFor(header)} rows={of(usage)} rowKey={({ key }) => key ?? "app"} />
            </SectionCard>
          ))}
          <p className="text-xs text-muted-foreground">
            Costs follow the price lists of the providers. The bill of the provider is what counts.
          </p>
        </>
      )}
    </div>
  );
};
