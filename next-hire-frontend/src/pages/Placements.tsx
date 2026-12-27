import { isAllowed } from "@/lib/access";
import { RefreshButton } from "@/components/shared/RefreshButton";
import { EditPlacementDialog, RecordPlacementDialog } from "@/components/placement/PlacementDialogs";
import {
  COMMISSION_REPORT,
  EXPORT_COLUMNS,
  formatMoney,
  getCandidateName,
  PERFORMANCE_REPORT,
  REVENUE_REPORT,
  type PlacementReport,
} from "@/components/placement/placementReports";
import { getErrorMessage } from "@/lib/errors";
import { IconButton } from "@/components/shared/IconButton";
import { ActionsMenuTrigger } from "@/components/ActionsMenuTrigger";
import { ExportMenu } from "@/components/shared/ExportMenu";
import { StatCardGrid } from "@/components/shared/StatCard";
import { RemovableChip } from "@/components/shared/RemovableChip";
import { NO_OPEN_WORK, OpenWorkChip } from "@/components/team/OpenWorkFilter";
import { useUrlFilters } from "@/hooks/useUrlFilters";
import { PageHeader } from "@/components/shared/PageHeader";
import { getStatusLabel } from "@/lib/status";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { useState, useMemo } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { DataGrid, type DataGridColumn } from "@/components/ui/data-grid";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Plus, Trophy, Banknote, Trash2, FileText, Pencil, TrendingUp, Award } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useServerTable } from "@/hooks/useServerTable";
import { usePlacementStats, usePlacementManagement } from "@/hooks/usePlacements";
import { Placement } from "@/services/placementService";
import { useAccess } from "@/hooks/useAccess";
import { downloadReportPdf } from "@/utils/exportData";
import { toast } from "sonner";
import { EmptyState, ErrorState } from "@/components/shared/States";
import { formatCompactCurrency, formatDay, formatPersonName, toDayValue } from "@/lib/format";
import { useConfirm } from "@/hooks/use-confirm";
import { TableSkeleton } from "@/components/Skeletons";

type StatusCard = "active" | "completed";

const toPlacementRow = (placement: Placement) => ({
  id: placement.id,
  placement_id: placement.placement_id || placement.id,
  candidateName: getCandidateName(placement),
  jobTitle: placement.job?.title,
  companyName: placement.job?.company_name,
  startDate: placement.start_date && formatDay(placement.start_date),
  salary: formatMoney(placement.salary, placement.salary_currency),
  commission: formatMoney(placement.commission_amount, placement.salary_currency),
  status: placement.status,
  placementType: getStatusLabel("placementType", placement.placement_type),
  recruiter: formatPersonName(placement.recruiter),
  margin: placement.commission_percentage != null ? `${placement.commission_percentage}%` : "",
  record: placement,
});

type PlacementRow = ReturnType<typeof toPlacementRow>;

const openPlacement = ({ placement_id }: PlacementRow) => `/dashboard/placements/${placement_id}`;

const COLUMNS: DataGridColumn<PlacementRow>[] = [
  { field: "placement_id", headerName: "ID", width: 140, filterable: false, link: openPlacement },
  {
    field: "candidateName",
    serverField: "candidate",
    headerName: "Candidate",
    width: 150,
    filterable: false,
    link: openPlacement,
  },
  {
    field: "status",
    headerName: "Status",
    width: 100,
    filterLabel: (value) => getStatusLabel("placement", value),
    renderCell: (row) => <StatusBadge kind="placement" value={row.status} />,
  },
  { field: "jobTitle", serverField: "job_title", headerName: "Job Title", width: 180 },
  { field: "companyName", serverField: "company_name", headerName: "Company", width: 140 },
  { field: "startDate", serverField: "start_date", headerName: "Start Date", width: 110, filterable: false },
  { field: "salary", headerName: "Salary", width: 100, filterable: false },
  {
    field: "placementType",
    hidden: true,
    serverField: "placement_type",
    headerName: "Type",
    width: 100,
    filterLabel: (value) => getStatusLabel("placementType", value),
  },
];

const RECRUITER_COLUMNS: DataGridColumn<PlacementRow>[] = [
  { field: "commission", serverField: "commission_amount", headerName: "Commission", width: 100, filterable: false },
  { field: "recruiter", hidden: true, headerName: "Recruiter", width: 120 },
  {
    field: "margin",
    hidden: true,
    serverField: "commission_percentage",
    headerName: "Commission %",
    width: 120,
    filterable: false,
  },
];

const Placements = () => {
  const navigate = useNavigate();
  const { may, seesPay } = useAccess();
  const confirm = useConfirm();

  const canRecord = may("placement.create");
  const isCandidate = may("candidate.ownProfile");

  const [statusFilter, setStatusFilter] = useState<StatusCard | "">("");
  const { filters, clearFilters: clearOpenWork } = useUrlFilters(NO_OPEN_WORK);
  const {
    rows: placements,
    totalItems,
    loading,
    error,
    isFiltered,
    refresh: refreshList,
    fetchAll,
    server,
  } = useServerTable<Placement>({
    endpoint: "/placements",
    rowsKey: "placements",
    params: { status: statusFilter || undefined, open_work_of: filters.open_work_of || undefined },
  });
  const { stats, loading: statsLoading, missing: noStats, refresh: refreshStats } = usePlacementStats();
  const refresh = () => {
    refreshList();
    refreshStats();
  };

  const { deletePlacement } = usePlacementManagement();

  const [recording, setRecording] = useState(false);
  const [editing, setEditing] = useState<Placement | null>(null);

  // Reports cover every matching placement, not only the page on screen.
  const handleReport = async ({ title, describe, columns }: PlacementReport) => {
    try {
      const rows = await fetchAll();
      if (!rows.length) {
        toast.error("No placements to report on");
        return;
      }
      const fileName = `${title.toLowerCase().replace(/ /g, "-")}-${toDayValue(new Date())}.pdf`;
      await downloadReportPdf(fileName, title, describe(rows), rows, columns);
      toast.success(`${title} generated`);
    } catch (err) {
      toast.error(getErrorMessage(err, `Couldn't generate the ${title.toLowerCase()}`));
    }
  };

  const handleDelete = async (placement: Placement) => {
    const agreed = await confirm({
      title: `Delete the placement for ${getCandidateName(placement)}?`,
      description: "This action cannot be undone.",
      confirmText: "Delete",
      variant: "destructive",
    });
    if (agreed && (await deletePlacement(placement.id))) refresh();
  };

  const activeCardId = statusFilter || (filters.open_work_of ? undefined : "all");
  const clearFilter = () => setStatusFilter("");
  const showAll = () => {
    clearFilter();
    clearOpenWork();
  };
  const count = (value?: number) => (value ?? 0).toString();
  // Offers don't count yet. Amounts can't be added across currencies, so the
  // server leaves them out when placements don't all share one.
  const hired = (stats?.activePlacements ?? 0) + (stats?.completedPlacements ?? 0);
  const cardMoney = (value?: number | null, currency?: string | null) => {
    if (!hired) return "—";
    return currency ? formatCompactCurrency(value, currency) || "—" : "Mixed";
  };

  const navigationCards = [
    {
      id: "active",
      title: "Active Placements",
      value: count(stats?.activePlacements),
      icon: Trophy,
      tone: "green" as const,
      onClick: () => setStatusFilter("active"),
    },
    {
      id: "completed",
      title: "Completed",
      value: count(stats?.completedPlacements),
      icon: Trophy,
      tone: "blue" as const,
      onClick: () => setStatusFilter("completed"),
    },
    {
      id: "all",
      title: "Total Placements",
      value: count(stats?.totalPlacements),
      icon: Trophy,
      tone: "orange" as const,
      onClick: showAll,
    },
    // Figures, not filters
    ...(canRecord
      ? [
          {
            title: "Total Commission",
            value: cardMoney(stats?.totalCommission, stats?.commissionCurrency),
            icon: Banknote,
            tone: "purple" as const,
          },
          {
            title: "Avg Salary",
            value: cardMoney(stats?.avgSalary, stats?.currency),
            icon: TrendingUp,
            tone: "indigo" as const,
          },
          {
            title: "Avg Commission %",
            value: stats?.avgCommissionPercentage ? `${Number(stats.avgCommissionPercentage.toFixed(1))}%` : "—",
            icon: Award,
            tone: "amber" as const,
          },
        ]
      : []),
  ];

  const tableRows = useMemo(() => placements.map(toPlacementRow), [placements]);

  const columns: DataGridColumn<PlacementRow>[] = canRecord
    ? [
        ...COLUMNS,
        ...RECRUITER_COLUMNS,
        {
          field: "actions",
          sortable: false,
          filterable: false,
          sticky: "right",
          headerName: "Actions",
          width: 80,
          renderCell: ({ record }) =>
            isAllowed(record, "placement.manage") && (
              <div className="flex items-center gap-1">
                <IconButton label="Edit Placement" icon={Pencil} size="icon-xs" onClick={() => setEditing(record)} />
                <IconButton
                  label="Delete Placement"
                  icon={Trash2}
                  size="icon-xs"
                  danger
                  onClick={() => handleDelete(record)}
                />
              </div>
            ),
        },
      ]
    : COLUMNS.filter(({ field }) => seesPay || field !== "salary");

  const hasFilters = isFiltered || statusFilter !== "" || filters.open_work_of !== "";
  const showGrid = totalItems > 0 || loading || hasFilters;

  return (
    <div className="space-y-4">
      {/* Header */}
      <PageHeader
        title={isCandidate ? "My Placements" : "Placements"}
        description={
          isCandidate
            ? "View your successful placements"
            : seesPay
              ? "Track successful placements and revenue"
              : "Track successful placements"
        }
        badges={
          <>
            <OpenWorkChip personId={filters.open_work_of} onRemove={clearOpenWork} />
            {statusFilter && <RemovableChip label={getStatusLabel("placement", statusFilter)} onRemove={clearFilter} />}
          </>
        }
        actions={
          <>
            <RefreshButton onClick={refresh} loading={loading} />
            {canRecord && (
              <>
                <ExportMenu name="Placements" fileName="placements" columns={EXPORT_COLUMNS} fetchRows={fetchAll} />

                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <ActionsMenuTrigger />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onClick={() => handleReport(REVENUE_REPORT)}>
                      <FileText />
                      Generate Revenue Report
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => handleReport(PERFORMANCE_REPORT)}>
                      <Trophy />
                      Performance Summary
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => handleReport(COMMISSION_REPORT)}>
                      <Banknote />
                      Commission Report
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>

                <Button onClick={() => setRecording(true)}>
                  <Plus />
                  Record Placement
                </Button>
              </>
            )}
          </>
        }
      />

      {/* Navigation Cards */}
      <StatCardGrid loading={statsLoading} missing={noStats} cards={navigationCards} activeId={activeCardId} />

      {/* Loading State */}
      {loading && totalItems === 0 && !hasFilters && (
        <Card className="border-border shadow-sm">
          <CardContent className="p-0">
            <TableSkeleton label="Loading placements" />
          </CardContent>
        </Card>
      )}

      {/* Error State */}
      {error && !loading && (
        <Card className="border-red-200 shadow-sm">
          <CardContent className="p-0">
            <ErrorState message={error} onRetry={refresh} />
          </CardContent>
        </Card>
      )}

      {/* Data Table */}
      {!error && !(loading && totalItems === 0 && !hasFilters) && (
        <Card className="border-border shadow-sm overflow-hidden">
          <CardContent className="p-0">
            {showGrid ? (
              <DataGrid
                rows={tableRows}
                columns={columns}
                onRowClick={(row) => navigate(openPlacement(row))}
                server={server}
                bulkActions={
                  canRecord
                    ? (selected) => (
                        <ExportMenu
                          name="Placements"
                          fileName="placements"
                          columns={EXPORT_COLUMNS}
                          fetchRows={() => selected.map((row) => row.record)}
                        />
                      )
                    : undefined
                }
              />
            ) : (
              <EmptyState
                icon={Trophy}

                title="No placements found"
                action={
                  canRecord && (
                    <Button onClick={() => navigate("/dashboard/jobs")} className="mt-4" variant="outline">
                      View Jobs
                    </Button>
                  )
                }
              />
            )}
          </CardContent>
        </Card>
      )}

      {recording && (
        <RecordPlacementDialog
          onClose={() => setRecording(false)}
          onDone={() => {
            setRecording(false);
            refresh();
          }}
        />
      )}
      {editing && (
        <EditPlacementDialog
          placement={editing}
          onClose={() => setEditing(null)}
          onDone={() => {
            setEditing(null);
            refresh();
          }}
        />
      )}
    </div>
  );
};

export default Placements;
