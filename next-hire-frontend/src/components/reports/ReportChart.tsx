import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { SectionCard } from "@/components/shared/SectionCard";
import { EmptyState } from "@/components/shared/States";
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";

/** Checked to stay apart for people who see colors differently. */
const COLORS = ["#0f9d6b", "#3b6fe0"];

interface ReportChartProps<Row> {
  title: string;
  rows: Row[];
  /** What the bars count. Two at most, in the same unit. */
  bars: { key: string; label: string; of: (row: Row) => number }[];
  nameOf: (row: Row) => string;
  /** The full name, for the box that opens on hover. */
  titleOf?: (row: Row) => string;
  /** For names that need room: the bars lie on their side. */
  isSideways?: boolean;
  /** Amounts of money, or plain numbers without this. */
  format?: (value: number) => string;
  emptyText: string;
}

/** Bars over time or side by side, with the exact numbers on hover. */
export const ReportChart = <Row,>({
  title,
  rows,
  bars,
  nameOf,
  titleOf = nameOf,
  isSideways = false,
  format,
  emptyText,
}: ReportChartProps<Row>) => {
  const write = format ?? ((value: number) => value.toLocaleString("en-US"));
  const data = rows.map((row) => ({
    name: nameOf(row),
    title: titleOf(row),
    ...Object.fromEntries(bars.map(({ key, of }) => [key, of(row)])),
  }));
  const isEmpty = !rows.some((row) => bars.some(({ of }) => of(row) > 0));
  const config = Object.fromEntries(bars.map(({ key, label }, index) => [key, { label, color: COLORS[index] }]));
  const numbers = {
    type: "number" as const,
    allowDecimals: false,
    tickLine: false,
    axisLine: false,
    tickFormatter: write,
  };
  const names = { type: "category" as const, dataKey: "name", tickLine: false, axisLine: false };
  return (
    <SectionCard title={title}>
      {isEmpty ? (
        <EmptyState compact title={emptyText} />
      ) : (
        <ChartContainer config={config} className="aspect-auto h-64 w-full">
          <BarChart
            data={data}
            layout={isSideways ? "vertical" : "horizontal"}
            barGap={2}
            margin={{ left: 0, right: 8 }}
          >
            <CartesianGrid vertical={isSideways} horizontal={!isSideways} strokeOpacity={0.5} />
            {isSideways ? <XAxis {...numbers} /> : <XAxis {...names} interval="equidistantPreserveStart" />}
            {isSideways ? <YAxis {...names} width={130} /> : <YAxis {...numbers} width={format ? 64 : 36} />}
            <ChartTooltip
              content={
                <ChartTooltipContent
                  labelFormatter={(_, [item]) => item?.payload.title}
                  formatter={(value, key) => (
                    <span className="flex w-full justify-between gap-4">
                      <span className="text-muted-foreground">{config[key]?.label}</span>
                      <span className="font-medium text-foreground">{write(Number(value))}</span>
                    </span>
                  )}
                />
              }
            />
            {bars.length > 1 && <ChartLegend content={<ChartLegendContent />} />}
            {bars.map(({ key }) => (
              <Bar
                key={key}
                dataKey={key}
                fill={`var(--color-${key})`}
                maxBarSize={28}
                radius={isSideways ? [0, 4, 4, 0] : [4, 4, 0, 0]}
              />
            ))}
          </BarChart>
        </ChartContainer>
      )}
    </SectionCard>
  );
};
