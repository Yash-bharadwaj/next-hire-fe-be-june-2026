import { Plus, Search, UserRound, Users, type LucideIcon } from "lucide-react";
import { Link } from "react-router-dom";
import { ActivityFeed } from "@/components/home/ActivityFeed";
import { CandidateOverview, MissingProfileParts } from "@/components/home/CandidateOverview";
import { HOME_CARDS } from "@/components/home/homeCards";
import { MyTasks } from "@/components/home/MyTasks";
import { VendorOpenRoles } from "@/components/home/VendorOpenRoles";
import { OutlookCalendar } from "@/components/OutlookCalendar";
import { PageHeader } from "@/components/shared/PageHeader";
import { StatCardGrid } from "@/components/shared/StatCard";
import { ErrorState } from "@/components/shared/States";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useAccess } from "@/hooks/useAccess";
import { useAuth } from "@/contexts/AuthContext";
import { useDashboard } from "@/hooks/useDashboard";

/** What people come here to do most. The main one last, where it stands out. */
const QUICK_ACTIONS: Record<string, { to: string; icon: LucideIcon; label: string }[]> = {
  recruiter: [
    { to: "/dashboard/search", icon: Search, label: "Search Candidates" },
    { to: "/dashboard/jobs/new", icon: Plus, label: "Create Job" },
  ],
  candidate: [
    { to: "/dashboard/profile", icon: UserRound, label: "My Profile" },
    { to: "/dashboard/job-search", icon: Search, label: "Find Jobs" },
  ],
  vendor: [
    { to: "/dashboard/vendor/candidates", icon: Users, label: "Candidate Pool" },
    { to: "/dashboard/vendor/jobs", icon: Search, label: "Job Board" },
  ],
};

const Home = () => {
  const { user } = useAuth();
  const { stats, loading, error, refresh } = useDashboard();
  const role = user?.role ?? "";
  const { mayOpen } = useAccess();
  const actions = (QUICK_ACTIONS[role] ?? []).filter(({ to }) => mayOpen(to));
  const cards = (HOME_CARDS[role]?.(stats ?? {}) ?? []).filter(({ to }) => !to || mayOpen(to));
  const firstName = user?.first_name || user?.email?.split("@")[0] || "there";

  return (
    <div className="space-y-4">
      <PageHeader
        title={`Welcome back, ${firstName}!`}
        description="Here is what needs your attention"
        actions={actions.map(({ to, icon: Icon, label }, index) => (
          <Button key={to} asChild variant={index === actions.length - 1 ? "default" : "outline"}>
            <Link to={to}>
              <Icon />
              {label}
            </Link>
          </Button>
        ))}
      />

      {error ? (
        <Card>
          <ErrorState compact title="Couldn't load your numbers" onRetry={refresh} />
        </Card>
      ) : (
        <StatCardGrid cards={cards} loading={loading} />
      )}

      {role === "candidate" && (
        <>
          <MissingProfileParts profile={stats?.profile} loading={loading} />
          <CandidateOverview />
        </>
      )}
      {role === "recruiter" && mayOpen("/dashboard/calendar") && <MyTasks />}
      {role === "vendor" && <VendorOpenRoles />}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
        <div className="lg:col-span-3">
          <ActivityFeed />
        </div>
        <div className="lg:col-span-2">
          <OutlookCalendar />
        </div>
      </div>
    </div>
  );
};

export default Home;
