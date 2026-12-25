import { ArrowUpRight, Briefcase } from "lucide-react";
import { Link } from "react-router-dom";
import { JobRowsSkeleton } from "@/components/Skeletons";
import { KeepHeight } from "@/components/shared/KeepHeight";
import { EmptyState, ErrorState } from "@/components/shared/States";
import { VendorJobList } from "@/components/vendor/VendorJobList";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useVendorJobs } from "@/hooks/useVendor";

const NEWEST = { page: 1, limit: 4 };

/** The newest jobs a vendor can send candidates for. */
export const VendorOpenRoles = () => {
  const { jobs, loading, error, refresh } = useVendorJobs(NEWEST);
  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <CardTitle>Newest Open Roles</CardTitle>
        <Button variant="ghost" size="sm" asChild>
          <Link to="/dashboard/vendor/jobs">
            View All
            <ArrowUpRight />
          </Link>
        </Button>
      </CardHeader>
      <CardContent>
        <KeepHeight id="home-open-roles" loading={loading}>
          {loading ? (
            <JobRowsSkeleton label="Loading open roles" />
          ) : error ? (
            <ErrorState compact message={error} onRetry={refresh} />
          ) : jobs.length === 0 ? (
            <EmptyState compact icon={Briefcase} title="No open roles for vendors right now" />
          ) : (
            <VendorJobList jobs={jobs} />
          )}
        </KeepHeight>
      </CardContent>
    </Card>
  );
};
