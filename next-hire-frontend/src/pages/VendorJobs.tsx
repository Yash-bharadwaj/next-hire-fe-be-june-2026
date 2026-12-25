import { useEffect } from "react";
import { Briefcase, MapPin, Tag, Users } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { VendorJobList } from "@/components/vendor/VendorJobList";
import { CardListSkeleton, Loaded } from "@/components/Skeletons";
import { ALL, FilterBar } from "@/components/shared/FilterBar";
import { PageHeader } from "@/components/shared/PageHeader";
import { RefreshButton } from "@/components/shared/RefreshButton";
import { EmptyState, ErrorState } from "@/components/shared/States";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ListPagination } from "@/components/ui/list-pagination";
import { useUrlFilters } from "@/hooks/useUrlFilters";
import { useVendorJobs } from "@/hooks/useVendor";
import { DEFAULT_PAGE_SIZE } from "@/lib/constants";
import { JOB_TYPE_OPTIONS, REMOTE_OPTIONS } from "@/lib/status";
import type { JobType } from "@/services/jobService";

const DEFAULT_FILTERS = { search: "", location: "", skills: "", type: ALL, remote: ALL };

const toQuery = (filters: typeof DEFAULT_FILTERS) => ({
  page: 1,
  limit: DEFAULT_PAGE_SIZE,
  search: filters.search || undefined,
  location: filters.location || undefined,
  skills: filters.skills || undefined,
  job_type: filters.type === ALL ? undefined : (filters.type as JobType),
  remote_work_allowed: filters.remote === ALL ? undefined : true,
});

const VendorJobs = () => {
  const { filters: chosen, setFilters, clearFilters } = useUrlFilters(DEFAULT_FILTERS);
  const navigate = useNavigate();

  const { jobs, loading, error, pagination, filters, searchJobs, refresh } = useVendorJobs(toQuery(chosen));

  useEffect(() => {
    searchJobs(toQuery(chosen));
  }, [chosen, searchJobs]);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Job Board"
        description="Open jobs that take candidates from vendors"
        actions={
          <>
            <RefreshButton loading={loading} onClick={() => refresh()} />
            <Button variant="outline" onClick={() => navigate("/dashboard/vendor/candidates")}>
              <Users />
              Manage Candidates
            </Button>
          </>
        }
      />

      <FilterBar
        search={{
          value: chosen.search,
          onChange: (search) => setFilters({ search }),
          placeholder: "Search by role, company or technology...",
        }}
        filters={[
          {
            type: "text",
            label: "Location",
            icon: MapPin,
            value: chosen.location,
            onChange: (location) => setFilters({ location }),
          },
          {
            type: "text",
            label: "Skills",
            icon: Tag,
            value: chosen.skills,
            onChange: (skills) => setFilters({ skills }),
          },
          {
            label: "Job type",
            allLabel: "All job types",
            value: chosen.type,
            onChange: (type) => setFilters({ type }),
            options: JOB_TYPE_OPTIONS,
          },
          {
            label: "Workplace",
            allLabel: "Any workplace",
            value: chosen.remote,
            onChange: (remote) => setFilters({ remote }),
            options: REMOTE_OPTIONS,
          },
        ]}
        onClear={clearFilters}
      />

      <Card>
        <CardHeader>
          <CardTitle>
            Open Roles <Loaded when={!loading || pagination.totalItems > 0}>({pagination.totalItems})</Loaded>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {loading && jobs.length === 0 ? (
            <CardListSkeleton label="Loading jobs" />
          ) : error ? (
            <ErrorState message={error} onRetry={refresh} />
          ) : jobs.length === 0 ? (
            <EmptyState
              icon={Briefcase}
              title="No jobs match your filters"
              description="Try other words, or fewer filters."
            />
          ) : (
            <VendorJobList jobs={jobs} />
          )}
          {pagination.totalPages > 1 && (
            <ListPagination
              className="mt-4 border-t border-border pt-4"
              page={pagination.currentPage}
              pageSize={pagination.itemsPerPage}
              totalItems={pagination.totalItems}
              onPageChange={(page) => searchJobs({ ...filters, page })}
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
};

export default VendorJobs;
