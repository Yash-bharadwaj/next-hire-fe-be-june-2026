import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";

export interface MonthlyTrendChartProps {
  /** One entry per month: the month's name in `month`, and its values. */
  data: object[];
  dataKey: string;
  label: string;
  color: string;
  kind: "line" | "bar";
}

const MonthlyTrendChart = ({ data, dataKey, label, color, kind }: MonthlyTrendChartProps) => {
  const Chart = kind === "line" ? LineChart : BarChart;
  return (
    <ChartContainer config={{ [dataKey]: { label, color } }}>
      <ResponsiveContainer width="100%" height={250}>
        <Chart data={data}>
          <CartesianGrid strokeDasharray="3 3" />
          <XAxis dataKey="month" />
          <YAxis />
          <ChartTooltip content={<ChartTooltipContent />} />
          {kind === "line" ? (
            <Line type="monotone" dataKey={dataKey} stroke={color} strokeWidth={2} />
          ) : (
            <Bar dataKey={dataKey} fill={color} />
          )}
        </Chart>
      </ResponsiveContainer>
    </ChartContainer>
  );
};

export default MonthlyTrendChart;
