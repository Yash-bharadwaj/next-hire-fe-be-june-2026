import { lazy, Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import type { MonthlyTrendChartProps } from "./MonthlyTrendChart";

// The charting library is large, so it is only downloaded when a chart is shown.
const LazyMonthlyTrendChart = lazy(() => import("./MonthlyTrendChart"));

export const MonthlyTrendChart = (props: MonthlyTrendChartProps) => (
  <Suspense fallback={<Skeleton className="h-[250px] w-full" />}>
    <LazyMonthlyTrendChart {...props} />
  </Suspense>
);
