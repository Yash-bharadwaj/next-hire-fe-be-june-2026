import { useApiQuery } from "@/hooks/useApiQuery";
import { SimpleTable } from "@/components/shared/SimpleTable";
import { ErrorState } from "@/components/shared/States";
import { formatDay } from "@/lib/format";
import { getStatusLabel } from "@/lib/status";
import { PageHeader } from "@/components/shared/PageHeader";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { candidateService } from "@/services/candidateService";
import { PageSkeleton } from "@/components/Skeletons";

const Onboarding = () => {
  const { data, loading, error, refresh } = useApiQuery({
    key: ["onboarding"],
    load: async () => (await candidateService.getOnboarding()).data,
    failureMessage: "Couldn't load onboarding",
  });
  const placements = data?.placements ?? [];
  const tasks = data?.tasks ?? [];

  if (loading) {
    return <PageSkeleton label="Loading onboarding" />;
  }

  if (error) {
    return (
      <div className="space-y-4">
        <PageHeader title="Onboarding" />
        <Card>
          <CardContent className="p-0">
            <ErrorState title="Couldn't load onboarding" message={error} onRetry={refresh} />
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <PageHeader title="Onboarding" description="View your placements and onboarding tasks after hire." />

      <Card>
        <CardHeader>
          <CardTitle>Placements</CardTitle>
        </CardHeader>
        <CardContent>
          {placements.length === 0 ? (
            <p className="text-muted-foreground">No placements yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <SimpleTable
                rows={placements}
                rowKey={(p) => p.id}
                columns={[
                  { header: "Job", className: "font-medium", cell: (p) => p.job?.title || "—" },
                  { header: "Company", cell: (p) => p.job?.company_name || "—" },
                  { header: "Status", cell: (p) => <StatusBadge kind="placement" value={p.status} /> },
                  { header: "Start Date", cell: (p) => (p.start_date ? formatDay(p.start_date) : "TBD") },
                  { header: "Work Mode", cell: (p) => getStatusLabel("workArrangement", p.work_arrangement) },
                ]}
              />
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Tasks</CardTitle>
        </CardHeader>
        <CardContent>
          {tasks.length === 0 ? (
            <p className="text-muted-foreground">No onboarding tasks assigned.</p>
          ) : (
            <div className="space-y-3">
              {tasks.map((t) => (
                <div key={t.id} className="border rounded-lg p-3 flex items-start justify-between">
                  <div>
                    <p className="font-medium text-foreground">{t.title}</p>
                    {t.due_date && <p className="text-sm text-muted-foreground">Due {formatDay(t.due_date)}</p>}
                  </div>
                  <StatusBadge kind="onboarding" value={t.status || "pending"} />
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
};

export default Onboarding;
