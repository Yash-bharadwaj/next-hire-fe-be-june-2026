import { Bar, BarChart, CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";

export interface MonthlyTrendChartProps {
  /** One entry per month: the month's name in `month`, and its values. */
  data: object[];
  /** The name of the period, when it isn't a month. */
  period?: string;
  dataKey: string;
  label: string;
  color: string;
  kind: "line" | "bar";
}

const MonthlyTrendChart = ({ data, period = "month", dataKey, label, color, kind }: MonthlyTrendChartProps) => {
  const Chart = kind === "line" ? LineChart : BarChart;
  // There is no quarter of a placement, but there is a quarter of a dollar.
  const hasFractions = data.some((entry) => !Number.isInteger((entry as Record<string, unknown>)[dataKey]));
  return (
    <ChartContainer config={{ [dataKey]: { label, color } }} className="aspect-auto h-64 w-full">
      <Chart data={data}>
        <CartesianGrid strokeDasharray="3 3" />
        <XAxis dataKey={period} />
        <YAxis allowDecimals={hasFractions} />
        <ChartTooltip content={<ChartTooltipContent />} />
        {kind === "line" ? (
          <Line type="monotone" dataKey={dataKey} stroke={color} strokeWidth={2} />
        ) : (
          <Bar dataKey={dataKey} fill={color} />
        )}
      </Chart>
    </ChartContainer>
  );
};

export default MonthlyTrendChart;
