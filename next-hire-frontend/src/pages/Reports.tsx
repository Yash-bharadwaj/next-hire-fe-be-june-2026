import { StatCardGrid } from "@/components/shared/StatCard";
import { PageHeader } from "@/components/shared/PageHeader";
import { ToneBadge } from "@/components/shared/StatusBadge";
import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  TrendingUp,
  DollarSign,
  Calendar,
  Download,
  Filter,
  Target,
  Clock,
  Building2,
  UserCheck,
  Star,
  Calculator,
  CreditCard,
  Trophy,
} from "lucide-react";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  ChartLegend,
  ChartLegendContent,
} from "@/components/ui/chart";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  LineChart,
  Line,
  PieChart as RechartsPieChart,
  Cell,
  Area,
  AreaChart,
  ComposedChart,
  Pie,
} from "recharts";

const VALID_REPORT_TABS = ["performance", "financial", "clients", "departments"];

const Reports = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get("tab");
  const activeTab = VALID_REPORT_TABS.includes(tabParam || "") ? tabParam! : "performance";

  const [selectedPeriod, setSelectedPeriod] = useState("last-30-days");

  // Enhanced sample data for charts
  const performanceData = [
    {
      month: "Jan",
      placements: 12,
      revenue: 180000,
      interviews: 45,
      applications: 230,
      submissionRate: 76,
      placementRate: 26.7,
      avgTimeToFill: 18,
      clientSatisfaction: 8.2,
    },
    {
      month: "Feb",
      placements: 18,
      revenue: 270000,
      interviews: 62,
      applications: 312,
      submissionRate: 82,
      placementRate: 29.0,
      avgTimeToFill: 16,
      clientSatisfaction: 8.5,
    },
    {
      month: "Mar",
      placements: 15,
      revenue: 225000,
      interviews: 51,
      applications: 267,
      submissionRate: 79,
      placementRate: 29.4,
      avgTimeToFill: 19,
      clientSatisfaction: 8.1,
    },
    {
      month: "Apr",
      placements: 22,
      revenue: 330000,
      interviews: 73,
      applications: 389,
      submissionRate: 85,
      placementRate: 30.1,
      avgTimeToFill: 15,
      clientSatisfaction: 8.7,
    },
    {
      month: "May",
      placements: 19,
      revenue: 285000,
      interviews: 58,
      applications: 298,
      submissionRate: 81,
      placementRate: 32.8,
      avgTimeToFill: 17,
      clientSatisfaction: 8.4,
    },
    {
      month: "Jun",
      placements: 25,
      revenue: 375000,
      interviews: 81,
      applications: 421,
      submissionRate: 88,
      placementRate: 30.9,
      avgTimeToFill: 14,
      clientSatisfaction: 8.9,
    },
  ];

  const departmentData = [
    {
      name: "IT",
      placements: 45,
      value: 45,
      fill: "#10b981",
      revenue: 675000,
      avgSalary: 95000,
      satisfaction: 8.6,
      growth: 12.5,
    },
    {
      name: "Healthcare",
      placements: 32,
      value: 32,
      fill: "#3b82f6",
      revenue: 480000,
      avgSalary: 78000,
      satisfaction: 8.3,
      growth: 8.2,
    },
    {
      name: "Finance",
      placements: 28,
      value: 28,
      fill: "#f59e0b",
      revenue: 420000,
      avgSalary: 85000,
      satisfaction: 8.1,
      growth: 15.3,
    },
    {
      name: "Engineering",
      placements: 38,
      value: 38,
      fill: "#ef4444",
      revenue: 570000,
      avgSalary: 105000,
      satisfaction: 8.8,
      growth: 22.1,
    },
    {
      name: "Sales",
      placements: 22,
      value: 22,
      fill: "#8b5cf6",
      revenue: 330000,
      avgSalary: 65000,
      satisfaction: 7.9,
      growth: -3.2,
    },
  ];

  const clientData = [
    {
      name: "TechCorp Inc",
      placements: 15,
      revenue: 225000,
      satisfaction: 9.2,
      retention: 98,
      lastProject: "2024-06-15",
      status: "active",
      contractValue: 450000,
    },
    {
      name: "HealthSystem LLC",
      placements: 12,
      revenue: 180000,
      satisfaction: 8.8,
      retention: 95,
      lastProject: "2024-06-10",
      status: "active",
      contractValue: 320000,
    },
    {
      name: "FinanceFirst",
      placements: 8,
      revenue: 120000,
      satisfaction: 8.5,
      retention: 92,
      lastProject: "2024-05-28",
      status: "active",
      contractValue: 280000,
    },
    {
      name: "Engineering Pro",
      placements: 18,
      revenue: 270000,
      satisfaction: 9.0,
      retention: 96,
      lastProject: "2024-06-12",
      status: "active",
      contractValue: 520000,
    },
    {
      name: "SalesForce Co",
      placements: 6,
      revenue: 90000,
      satisfaction: 7.8,
      retention: 88,
      lastProject: "2024-04-20",
      status: "at-risk",
      contractValue: 150000,
    },
  ];

  const financialMetrics = [
    {
      metric: "Gross Revenue",
      value: "$1.67M",
      progress: { value: 111, label: "Target: $1.5M" },
      trend: 12.5,
      color: "green",
    },
    {
      metric: "Profit Margin",
      value: "28.5%",
      progress: { value: 114, label: "Target: 25%" },
      trend: 3.2,
      color: "blue",
    },
    {
      metric: "Cost per Hire",
      value: "$4,250",
      progress: { value: 85, label: "Target: $5,000" },
      trend: -15.0,
      color: "purple",
    },
    {
      metric: "Collection Rate",
      value: "94.8%",
      progress: { value: 99.8, label: "Target: 95%" },
      trend: -0.2,
      color: "orange",
    },
  ];

  const chartConfig = {
    placements: { label: "Placements", color: "#10b981" },
    revenue: { label: "Revenue", color: "#3b82f6" },
    interviews: { label: "Interviews", color: "#f59e0b" },
    satisfaction: { label: "Satisfaction", color: "#10b981" },
    retention: { label: "Retention %", color: "#3b82f6" },
    applications: { label: "Applications", color: "#8b5cf6" },
    submissionRate: { label: "Submission Rate %", color: "#ef4444" },
    placementRate: { label: "Placement Rate %", color: "#10b981" },
  };

  const reportCards = [
    {
      title: "Total Revenue",
      value: "$1.67M",
      hint: "+12.5% from last period",
      hintTone: "good" as const,
      icon: DollarSign,
      tone: "green" as const,
      progress: { value: 111, label: "Target: $1.5M" },
    },
    {
      title: "Total Placements",
      value: "111",
      hint: "+8.3% from last period",
      hintTone: "good" as const,
      icon: Trophy,
      tone: "blue" as const,
      progress: { value: 111, label: "Target: 100" },
    },
    {
      title: "Client Satisfaction",
      value: "8.5/10",
      hint: "+0.3 from last period",
      hintTone: "good" as const,
      icon: TrendingUp,
      tone: "purple" as const,
      progress: { value: 106, label: "Target: 8.0" },
    },
    {
      title: "Active Clients",
      value: "48",
      hint: "+5 from last period",
      hintTone: "good" as const,
      icon: Building2,
      tone: "orange" as const,
      progress: { value: 107, label: "Target: 45" },
    },
  ];

  return (
    <div className="space-y-6 max-w-full overflow-hidden">
      {/* Header */}
      <PageHeader
        title="Reports & Analytics"
        description="Comprehensive business insights and performance metrics"
        actions={
          <>
            <Select value={selectedPeriod} onValueChange={setSelectedPeriod}>
              <SelectTrigger className="w-40" aria-label="Period">
                <Calendar className="size-4 mr-2" />
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="last-7-days">Last 7 Days</SelectItem>
                <SelectItem value="last-30-days">Last 30 Days</SelectItem>
                <SelectItem value="last-90-days">Last 90 Days</SelectItem>
                <SelectItem value="last-year">Last Year</SelectItem>
              </SelectContent>
            </Select>
            <Button variant="outline" size="sm">
              <Filter />
              Filters
            </Button>
            <Button size="sm">
              <Download />
              Export
            </Button>
          </>
        }
      />

      {/* Summary Cards with Progress */}
      <StatCardGrid cards={reportCards} />

      {/* Main Reports Tabs */}
      <Tabs
        value={activeTab}
        onValueChange={(value) =>
          setSearchParams((params) => {
            params.set("tab", value);
            return params;
          })
        }
        className="space-y-6"
      >
        <TabsList>
          <TabsTrigger value="performance">Performance</TabsTrigger>
          <TabsTrigger value="financial">Financial</TabsTrigger>
          <TabsTrigger value="clients">Clients</TabsTrigger>
          <TabsTrigger value="departments">Departments</TabsTrigger>
        </TabsList>

        <TabsContent value="performance" className="space-y-6">
          {/* Performance KPI Cards */}
          <StatCardGrid
            cards={[
              {
                title: "Placement Rate",
                value: "29.8%",
                hint: "+2.1% vs last month",
                icon: Target,
                tone: "green",
                hintTone: "good",
              },
              {
                title: "Avg Time to Fill",
                value: "16.5 days",
                hint: "-1.2 days vs last month",
                icon: Clock,
                tone: "blue",
                hintTone: "good",
              },
              {
                title: "Submission Rate",
                value: "82.1%",
                hint: "+3.5% vs last month",
                icon: UserCheck,
                tone: "purple",
                hintTone: "good",
              },
              {
                title: "Client Satisfaction",
                value: "8.5/10",
                hint: "+0.3 vs last month",
                icon: Star,
                tone: "orange",
                hintTone: "good",
              },
            ]}
          />

          {/* Performance Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card className="border-border shadow-sm">
              <CardHeader>
                <CardTitle>Placements vs Applications</CardTitle>
              </CardHeader>
              <CardContent>
                <ChartContainer config={chartConfig} className="aspect-auto h-80 w-full">
                  <ComposedChart data={performanceData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(0,0,0,0.1)" />
                    <XAxis dataKey="month" />
                    <YAxis yAxisId="left" />
                    <YAxis yAxisId="right" orientation="right" />
                    <ChartTooltip content={<ChartTooltipContent />} />
                    <ChartLegend content={<ChartLegendContent />} />
                    <Bar yAxisId="left" dataKey="applications" fill="var(--color-applications)" radius={[4, 4, 0, 0]} />
                    <Line
                      yAxisId="right"
                      type="monotone"
                      dataKey="placements"
                      stroke="var(--color-placements)"
                      strokeWidth={3}
                    />
                  </ComposedChart>
                </ChartContainer>
              </CardContent>
            </Card>

            <Card className="border-border shadow-sm">
              <CardHeader>
                <CardTitle>Conversion Rates</CardTitle>
              </CardHeader>
              <CardContent>
                <ChartContainer config={chartConfig} className="aspect-auto h-80 w-full">
                  <LineChart data={performanceData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(0,0,0,0.1)" />
                    <XAxis dataKey="month" />
                    <YAxis domain={[0, 100]} />
                    <ChartTooltip content={<ChartTooltipContent />} />
                    <ChartLegend content={<ChartLegendContent />} />
                    <Line
                      type="monotone"
                      dataKey="submissionRate"
                      stroke="var(--color-submissionRate)"
                      strokeWidth={3}
                    />
                    <Line type="monotone" dataKey="placementRate" stroke="var(--color-placementRate)" strokeWidth={3} />
                  </LineChart>
                </ChartContainer>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="financial" className="space-y-6">
          {/* Financial KPI Cards */}
          <StatCardGrid
            cards={financialMetrics.map((metric) => ({
              title: metric.metric,
              value: metric.value,
              hint: `${metric.trend >= 0 ? "+" : ""}${metric.trend}% vs target`,
              hintTone: metric.trend >= 0 ? "good" : "bad",
              icon: Calculator,
              tone: "green",
              progress: metric.progress,
            }))}
          />

          {/* Financial Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card className="border-border shadow-sm">
              <CardHeader>
                <CardTitle>Revenue & Profit Trend</CardTitle>
              </CardHeader>
              <CardContent>
                <ChartContainer config={chartConfig} className="aspect-auto h-80 w-full">
                  <AreaChart
                    data={performanceData.map((d) => ({
                      ...d,
                      profit: d.revenue * 0.285,
                      costs: d.revenue * 0.715,
                    }))}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(0,0,0,0.1)" />
                    <XAxis dataKey="month" />
                    <YAxis />
                    <ChartTooltip content={<ChartTooltipContent />} />
                    <ChartLegend content={<ChartLegendContent />} />
                    <Area
                      type="monotone"
                      dataKey="revenue"
                      stackId="1"
                      stroke="#3b82f6"
                      fill="#3b82f6"
                      fillOpacity={0.6}
                    />
                    <Area
                      type="monotone"
                      dataKey="profit"
                      stackId="2"
                      stroke="#10b981"
                      fill="#10b981"
                      fillOpacity={0.8}
                    />
                  </AreaChart>
                </ChartContainer>
              </CardContent>
            </Card>

            <Card className="border-border shadow-sm">
              <CardHeader>
                <CardTitle>Revenue by Department</CardTitle>
              </CardHeader>
              <CardContent>
                <ChartContainer config={chartConfig} className="aspect-auto h-80 w-full">
                  <BarChart data={departmentData} layout="horizontal">
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(0,0,0,0.1)" />
                    <XAxis type="number" />
                    <YAxis type="category" dataKey="name" width={80} />
                    <ChartTooltip content={<ChartTooltipContent />} />
                    <Bar dataKey="revenue" fill="#3b82f6" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ChartContainer>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="clients" className="space-y-6">
          {/* Client Overview Cards */}
          <StatCardGrid
            cards={[
              {
                title: "Active Clients",
                value: "48",
                hint: "+5 new this month",
                icon: Building2,
                tone: "green",
                hintTone: "good",
              },
              {
                title: "Client Retention",
                value: "94.2%",
                hint: "+1.5% vs last quarter",
                icon: UserCheck,
                tone: "blue",
                hintTone: "good",
              },
              {
                title: "Avg Contract Value",
                value: "$344K",
                hint: "+8.2% vs last quarter",
                icon: CreditCard,
                tone: "purple",
                hintTone: "good",
              },
            ]}
          />

          {/* Client Performance Table */}
          <Card className="border-border shadow-sm">
            <CardHeader>
              <CardTitle>Top Clients Performance</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                {clientData.map((client, index) => (
                  <div
                    key={index}
                    className="flex items-center justify-between p-4 border border-border rounded-lg hover:bg-surface transition-colors"
                  >
                    <div className="flex items-center gap-4">
                      <div className="w-12 h-12 bg-primary/10 rounded-full flex items-center justify-center">
                        <Building2 className="size-6 text-primary" />
                      </div>
                      <div>
                        <h4 className="font-semibold text-foreground">{client.name}</h4>
                        <p className="text-sm text-muted-foreground">{client.placements} placements</p>
                      </div>
                    </div>
                    <div className="grid grid-cols-4 gap-6 text-center">
                      <div>
                        <p className="text-sm text-muted-foreground">Revenue</p>
                        <p className="font-semibold text-foreground">${(client.revenue / 1000).toFixed(0)}K</p>
                      </div>
                      <div>
                        <p className="text-sm text-muted-foreground">Satisfaction</p>
                        <p className="font-semibold text-green-600">{client.satisfaction}/10</p>
                      </div>
                      <div>
                        <p className="text-sm text-muted-foreground">Retention</p>
                        <p className="font-semibold text-blue-600">{client.retention}%</p>
                      </div>
                      <div>
                        <ToneBadge tone={client.status === "active" ? "green" : "red"}>
                          {client.status === "active" ? "Active" : "At Risk"}
                        </ToneBadge>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="departments" className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card className="border-border shadow-sm">
              <CardHeader>
                <CardTitle>Department Revenue Distribution</CardTitle>
              </CardHeader>
              <CardContent>
                <ChartContainer config={chartConfig} className="aspect-auto h-80 w-full">
                  <RechartsPieChart>
                    <Pie
                      data={departmentData}
                      cx="50%"
                      cy="50%"
                      labelLine={false}
                      label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                      outerRadius={100}
                      fill="#8884d8"
                      dataKey="revenue"
                    >
                      {departmentData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.fill} />
                      ))}
                    </Pie>
                    <ChartTooltip content={<ChartTooltipContent />} />
                  </RechartsPieChart>
                </ChartContainer>
              </CardContent>
            </Card>

            <Card className="border-border shadow-sm">
              <CardHeader>
                <CardTitle>Department Performance Metrics</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {departmentData.map((dept, index) => (
                  <div key={index} className="p-4 border border-border rounded-lg">
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex items-center gap-3">
                        <div className="w-4 h-4 rounded-full" style={{ backgroundColor: dept.fill }}></div>
                        <span className="font-semibold text-foreground">{dept.name}</span>
                      </div>
                      <ToneBadge tone={dept.growth >= 0 ? "green" : "red"}>
                        {dept.growth >= 0 ? "+" : ""}
                        {dept.growth}%
                      </ToneBadge>
                    </div>
                    <div className="grid grid-cols-4 gap-4 text-sm">
                      <div>
                        <p className="text-muted-foreground">Placements</p>
                        <p className="font-semibold text-foreground">{dept.placements}</p>
                      </div>
                      <div>
                        <p className="text-muted-foreground">Revenue</p>
                        <p className="font-semibold text-foreground">${(dept.revenue / 1000).toFixed(0)}K</p>
                      </div>
                      <div>
                        <p className="text-muted-foreground">Avg Salary</p>
                        <p className="font-semibold text-foreground">${(dept.avgSalary / 1000).toFixed(0)}K</p>
                      </div>
                      <div>
                        <p className="text-muted-foreground">Satisfaction</p>
                        <p className="font-semibold text-foreground">{dept.satisfaction}/10</p>
                      </div>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
};

export default Reports;
