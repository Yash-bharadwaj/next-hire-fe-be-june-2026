import { RefreshButton } from "@/components/shared/RefreshButton";
import { getErrorMessage } from "@/lib/errors";
import { Field } from "@/components/shared/Field";
import { ErrorState } from "@/components/shared/States";
import { StatCardGrid } from "@/components/shared/StatCard";
import { PageHeader } from "@/components/shared/PageHeader";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  BarChart3,
  TrendingUp,
  Users,
  Briefcase,
  Banknote,
  Clock,
  Target,
  Activity,
  PieChart,
  LineChart,
  Download,
  Trophy,
} from "lucide-react";
import { useDashboard } from "@/hooks/useDashboard";
import { recruiterService, RecruiterGoals } from "@/services/recruiterService";
import { downloadCsv } from "@/utils/csv";
import { formatCurrency, formatElapsed } from "@/lib/format";
import { RowsSkeleton } from "@/components/Skeletons";
import { useAccess } from "@/hooks/useAccess";

const Dashboards = () => {
  const { mayOpen, seesPay } = useAccess();
  const navigate = useNavigate();
  const { stats, loading, error, refresh } = useDashboard();

  const [showGoalsDialog, setShowGoalsDialog] = useState(false);
  const [goalsForm, setGoalsForm] = useState<RecruiterGoals>({});
  const [loadingGoals, setLoadingGoals] = useState(false);
  const [savingGoals, setSavingGoals] = useState(false);

  const openGoalsDialog = async () => {
    setShowGoalsDialog(true);
    setLoadingGoals(true);
    try {
      const res = await recruiterService.getGoals();
      setGoalsForm(res.data.goals || {});
    } catch (err) {
      toast.error(getErrorMessage(err, "Couldn't load goals"));
    } finally {
      setLoadingGoals(false);
    }
  };

  const handleSaveGoals = async () => {
    setSavingGoals(true);
    try {
      await recruiterService.updateGoals(goalsForm);
      toast.success("Goals updated");
      setShowGoalsDialog(false);
    } catch (err) {
      toast.error(getErrorMessage(err, "Couldn't save goals"));
    } finally {
      setSavingGoals(false);
    }
  };

  const handleExportData = () => {
    if (!stats) {
      toast.error("No dashboard data to export yet");
      return;
    }
    downloadCsv(`dashboard-metrics-${new Date().toISOString().slice(0, 10)}.csv`, getDashboardMetrics(), [
      { header: "Metric", accessor: (m) => m.title },
      { header: "Value", accessor: (m) => m.value },
      { header: "Change", accessor: (m) => m.hint || "" },
    ]);
    toast.success("Dashboard metrics exported");
  };

  // Create dynamic metrics based on real data
  const getDashboardMetrics = () => {
    // Empty until the numbers arrive; the cards show placeholders meanwhile.
    const overview: Partial<NonNullable<typeof stats>["overview"]> = stats?.overview ?? {};

    const { totalSubmissions = 0, totalPlacements = 0 } = overview;
    const successRate = totalSubmissions > 0 ? ((totalPlacements / totalSubmissions) * 100).toFixed(1) : "0";

    const formatChange = (percent?: number | null) =>
      percent === null || percent === undefined ? null : `${percent > 0 ? "+" : ""}${percent}% from last month`;

    const revenueChange = formatChange(overview.revenueChangePercent);
    const responseTimeChange = formatChange(overview.responseTimeChangePercent);

    const changeTone = (change: string | null, increaseIsGood: boolean): "good" | "bad" =>
      change?.startsWith("+") === increaseIsGood ? "good" : "bad";

    const revenue = [
      {
        title: "Total Revenue",
        value: overview.revenueCurrency
          ? formatCurrency(overview.totalRevenue || 0, overview.revenueCurrency)
          : overview.totalRevenue
            ? "Mixed"
            : formatCurrency(0),
        hint: revenueChange,
        hintTone: changeTone(revenueChange, true),
        icon: Banknote,
        tone: "green" as const,
      },
    ];
    return [
      ...(seesPay ? revenue : []),
      {
        title: "Active Placements",
        value: overview.activePlacements?.toString() || "0",
        icon: Trophy,
        tone: "blue" as const,
      },
      {
        title: "Success Rate",
        value: `${successRate}%`,
        icon: TrendingUp,
        tone: "purple" as const,
      },
      {
        title: "Response Time",
        value: overview.avgResponseHours != null ? formatElapsed(overview.avgResponseHours * 3_600_000) : "—",
        hint: responseTimeChange,
        hintTone: changeTone(responseTimeChange, false),
        icon: Clock,
        tone: "orange" as const,
      },
    ];
  };

  const dashboardMetrics = getDashboardMetrics();

  const dashboardCards = [
    {
      title: "Executive Dashboard",
      description: "What your placements bring in, and from whom",
      features: ["Revenue over Time", "Revenue by Client", "Commission, Margin and Salary"],
      icon: BarChart3,
      color: "from-emerald-400/20 to-teal-600/20",
      route: "/dashboard/reports?tab=financial",
    },
    {
      title: "Recruiter Dashboard",
      description: "What needs your attention today",
      features: ["Interviews Today", "Applications to Review", "Tasks and Calendar"],
      icon: Users,
      color: "from-blue-400/20 to-indigo-600/20",
      route: "/dashboard",
    },
    {
      title: "Sales Dashboard",
      description: "The clients you work for, and who comes back",
      features: ["Active Clients", "Open Jobs by Client", "Clients That Came Back"],
      icon: Briefcase,
      color: "from-purple-400/20 to-violet-600/20",
      route: "/dashboard/reports?tab=clients",
    },
    {
      title: "Performance Dashboard",
      description: "How fast and how often applications turn into placements",
      features: ["Interview and Placement Rate", "Time to Fill", "Progress towards Your Goals"],
      icon: Activity,
      color: "from-amber-400/20 to-orange-600/20",
      route: "/dashboard/reports",
    },
    {
      title: "Industry Dashboard",
      description: "Which industries your jobs and placements come from",
      features: ["Applications by Industry", "Placements by Industry", "Revenue by Industry"],
      icon: PieChart,
      color: "from-pink-400/20 to-rose-600/20",
      route: "/dashboard/reports?tab=industries",
    },
    {
      title: "Yearly Dashboard",
      description: "The last 12 months, compared with the year before",
      features: ["Applications by Month", "Placements by Month", "Revenue by Month"],
      icon: LineChart,
      color: "from-cyan-400/20 to-blue-600/20",
      route: "/dashboard/reports?period=year",
    },
  ];

  return (
    <div className="space-y-6 max-w-full overflow-hidden">
      {/* Header */}
      <PageHeader
        title="Analytics Dashboards"
        description="Comprehensive insights and performance metrics"
        actions={
          <>
            <RefreshButton onClick={refresh} loading={loading} />
          </>
        }
      />

      {/* Key Metrics */}
      {error ? (
        <Card>
          <ErrorState title="The figures could not be loaded" onRetry={refresh} />
        </Card>
      ) : (
        <StatCardGrid cards={dashboardMetrics} loading={loading} />
      )}

      {/* Dashboard Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {dashboardCards
          .filter(({ route }) => mayOpen(route))
          .map((dashboard, index) => {
            const IconComponent = dashboard.icon;
            return (
              <Card
                key={index}
                className="relative overflow-hidden border-0 shadow-md hover:shadow-lg transition-all duration-500 hover:-translate-y-1 group cursor-pointer backdrop-blur-xl bg-white/30"
              >
                <div className={`absolute inset-0 bg-gradient-to-br ${dashboard.color}`}></div>
                <div className="absolute inset-0 bg-gradient-to-br from-white/50 via-white/30 to-transparent"></div>
                <CardHeader className="relative pb-4">
                  <div className="flex items-start justify-between mb-2">
                    <div className="p-3 rounded-xl bg-white/40 backdrop-blur-sm shadow-sm group-hover:bg-white/50 transition-all border border-white/30">
                      <IconComponent className="size-6 text-foreground/80" />
                    </div>
                  </div>
                  <CardTitle className="mb-2">{dashboard.title}</CardTitle>
                  <p className="text-sm text-muted-foreground leading-relaxed">{dashboard.description}</p>
                </CardHeader>
                <CardContent className="relative pt-0">
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-foreground/80 mb-2 uppercase tracking-wide">
                      What You See
                    </p>
                    {dashboard.features.map((feature, featureIndex) => (
                      <div key={featureIndex} className="flex items-center gap-2">
                        <div className="w-1.5 h-1.5 rounded-full bg-green-500"></div>
                        <span className="text-xs text-muted-foreground">{feature}</span>
                      </div>
                    ))}
                  </div>
                  <Button className="w-full mt-4" size="sm" onClick={() => navigate(dashboard.route)}>
                    Open Dashboard
                  </Button>
                </CardContent>
              </Card>
            );
          })}
      </div>

      {/* Quick Actions */}
      <Card className="backdrop-blur-xl bg-white/30 border border-white/20 shadow-md">
        <CardHeader className="border-b border-white/20 pb-4">
          <CardTitle>Quick Actions</CardTitle>
        </CardHeader>
        <CardContent className="pt-4">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
            {mayOpen("/dashboard/reports") && (
              <>
                <Button
                  variant="outline"
                  className="justify-start border-white/30 hover:bg-white/20 backdrop-blur-sm"
                  onClick={() => navigate("/dashboard/reports")}
                >
                  <BarChart3 />
                  Generate Report
                </Button>
                <Button
                  variant="outline"
                  className="justify-start border-white/30 hover:bg-white/20 backdrop-blur-sm"
                  onClick={() => navigate("/dashboard/reports?period=year")}
                >
                  <TrendingUp />
                  View Trends
                </Button>
              </>
            )}
            <Button
              variant="outline"
              className="justify-start border-white/30 hover:bg-white/20 backdrop-blur-sm"
              onClick={openGoalsDialog}
            >
              <Target />
              Set Goals
            </Button>
            <Button
              variant="outline"
              className="justify-start border-white/30 hover:bg-white/20 backdrop-blur-sm"
              onClick={handleExportData}
            >
              <Download />
              Export Data
            </Button>
          </div>
        </CardContent>
      </Card>

      <Dialog open={showGoalsDialog} onOpenChange={setShowGoalsDialog}>
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>Set Monthly Goals</DialogTitle>
            <DialogDescription>The Reports page shows how far you are in the last 30 days.</DialogDescription>
          </DialogHeader>
          {loadingGoals ? (
            <RowsSkeleton label="Loading goals" />
          ) : (
            <div className="space-y-4">
              <Field label="Placements Target">
                <Input
                  type="number"
                  min={0}
                  value={goalsForm.placements ?? ""}
                  onChange={(e) =>
                    setGoalsForm({
                      ...goalsForm,
                      placements: e.target.value === "" ? undefined : Number(e.target.value),
                    })
                  }
                  placeholder="e.g. 10"
                />
              </Field>
              <Field label="Revenue Target (USD)">
                <Input
                  type="number"
                  min={0}
                  value={goalsForm.revenue ?? ""}
                  onChange={(e) =>
                    setGoalsForm({ ...goalsForm, revenue: e.target.value === "" ? undefined : Number(e.target.value) })
                  }
                  placeholder="e.g. 50000"
                />
              </Field>
              <Field label="Submissions Target">
                <Input
                  type="number"
                  min={0}
                  value={goalsForm.submissions ?? ""}
                  onChange={(e) =>
                    setGoalsForm({
                      ...goalsForm,
                      submissions: e.target.value === "" ? undefined : Number(e.target.value),
                    })
                  }
                  placeholder="e.g. 40"
                />
              </Field>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowGoalsDialog(false)}>
              Cancel
            </Button>
            <Button onClick={handleSaveGoals} disabled={loadingGoals} loading={savingGoals}>
              Save Goals
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default Dashboards;
