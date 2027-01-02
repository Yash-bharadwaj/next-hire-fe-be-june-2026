import { SimilarCandidatesDialog } from "@/components/candidate-detail/SimilarCandidatesDialog";
import type { SimilarCandidate } from "@/services/candidateSearchService";
import { Allowed } from "@/components/shared/Allowed";
import { cn } from "@/lib/utils";
import { isAllowed } from "@/lib/access";
import { AllowedRowsButton, DeleteSelectedButton } from "@/components/shared/AllowedRowsButton";
import { RefreshButton } from "@/components/shared/RefreshButton";
import { isAxiosError } from "axios";
import { getErrorMessage } from "@/lib/errors";
import { AiImportDialog } from "@/components/shared/AiImportDialog";
import { ValueFormDialog } from "@/components/shared/ValueFormDialog";
import { NEW_CANDIDATE_FIELDS, fieldsFor, isDraft } from "@/lib/candidateFields";
import { withoutEmpty } from "@/lib/valueForm";
import { useAction } from "@/hooks/useAction";
import { IconButton } from "@/components/shared/IconButton";
import type { CsvColumn } from "@/utils/csv";
import { ExportMenu } from "@/components/shared/ExportMenu";
import { StatCardGrid } from "@/components/shared/StatCard";
import { PageHeader } from "@/components/shared/PageHeader";
import { getStatusLabel } from "@/lib/status";
import { Banner } from "@/components/shared/Banner";
import { StatusBadge, ToneBadge } from "@/components/shared/StatusBadge";
import { ActionsMenuTrigger } from "@/components/ActionsMenuTrigger";
import { useMemo, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { DataGrid, type DataGridColumn } from "@/components/ui/data-grid";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Plus,
  User,
  Star,
  FileText,
  Briefcase,
  Users,
  Trash2,
  Pencil,
  Upload,
  Mail,
  UserCheck,
  CheckCircle,
  Send,
  Bot,
  CalendarCheck,
  ChevronDown,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useCandidateStats } from "@/hooks/useCandidateSearch";
import { useServerTable } from "@/hooks/useServerTable";
import {
  candidateSearchService,
  type CandidateProfile,
  type CreateCandidateRequest,
} from "@/services/candidateSearchService";
import { toast } from "sonner";
import { formatRecordNumber, formatDate, formatCompactCurrency, formatYears, formatFullName } from "@/lib/format";
import { BulkUpdateDialog } from "@/components/BulkUpdateDialog";
import { SoonMenuItem } from "@/components/SoonMenuItem";
import { emailEveryone, runBulk } from "@/lib/bulk";
import { EmptyState, ErrorState } from "@/components/shared/States";
import { useConfirm } from "@/hooks/use-confirm";
import { TableSkeleton } from "@/components/Skeletons";
import { useAccess } from "@/hooks/useAccess";

// Animated step messages shown while the AI parses a resume. Purely
// presentational - the backend does this in one request, so progress is
// simulated to keep the user informed during the (sometimes 30-60s) wait.
const RESUME_IMPORT_STEPS = [
  "Reading the resume...",
  "Picking out skills and experience...",
  "Sorting work history and education...",
  "Creating the candidate...",
];

type CardFilter = "active" | "available" | "interviewing" | "placed" | "draft";

// What each summary card shows in the table when clicked.
const CARD_FILTERS: Record<CardFilter, Record<string, string>> = {
  active: { stage: "active" },
  available: { availability_status: "available" },
  interviewing: { stage: "interviewing" },
  placed: { stage: "placed" },
  draft: { stage: "draft" },
};

const AVAILABILITY_OPTIONS = [
  { value: "available", label: "Available" },
  { value: "interviewing", label: "Interviewing" },
  { value: "not_available", label: "Not Available" },
];

const toCandidateRow = (c: CandidateProfile) => ({
  id: c.id,
  candidate_id: c.candidate_id || c.id,
  name: formatFullName(c),
  title: c.experiences?.[0]?.job_title || (c.bio ? candidateSearchService.truncateText(c.bio) : ""),
  location: c.location || "—",
  experience: formatYears(c.experience_years),
  status: getStatusLabel("availability", c.availability_status),
  status_raw: c.availability_status,
  currentSalary: c.current_salary && formatCompactCurrency(c.current_salary, c.salary_currency),
  expectedSalary: c.expected_salary && formatCompactCurrency(c.expected_salary, c.salary_currency),
  submissions: c.submissions_count || 0,
  rating: c.rating != null ? Number(c.rating).toFixed(1) : "Not Rated",
  lastContact: c.updated_at || c.created_at,
  email: c.user?.email,
  is_draft: isDraft(c),
  phone: c.phone,
  may: c.may,
});

type CandidateRow = ReturnType<typeof toCandidateRow>;

const candidatePage = (candidate: { id: string }) => `/dashboard/candidates/${candidate.id}`;

const Candidates = () => {
  const { seesPay } = useAccess();
  const navigate = useNavigate();
  const confirm = useConfirm();
  const { stats, loading: statsLoading, missing: noStats, refresh: refreshStats } = useCandidateStats();
  const [cardFilter, setCardFilter] = useState<CardFilter | null>(null);
  const {
    rows: candidates,
    totalItems,
    loading,
    error,
    isFiltered,
    refresh: refreshList,
    fetchAll,
    server,
  } = useServerTable<CandidateProfile>({
    endpoint: "/candidate-search/search",
    rowsKey: "candidates",
    params: cardFilter ? CARD_FILTERS[cardFilter] : undefined,
  });
  const refresh = () => {
    refreshList();
    refreshStats();
  };
  // The candidates that the open "change status" dialog applies to.
  const [selectedCandidates, setSelectedCandidates] = useState<CandidateRow[]>([]);
  const [showStatusDialog, setShowStatusDialog] = useState(false);

  const [showAddDialog, setShowAddDialog] = useState(false);
  const { busy: creating, runAndConfirm } = useAction();
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const [showParseDialog, setShowParseDialog] = useState(false);

  const handleViewCandidate = (candidateId: string) => {
    navigate(`/dashboard/candidates/${candidateId}`);
  };

  /** An uploaded resume of somebody who may be here already. */
  const [unsure, setUnsure] = useState<{ file: File; similar: SimilarCandidate[]; canAdd: boolean }>();

  const handleEditCandidate = (candidateId: string) => {
    navigate(`/dashboard/candidates/${candidateId}?edit=true`);
  };

  const handleCreateCandidate = async (values: Record<string, unknown>) => {
    const added = await runAndConfirm(
      () => candidateSearchService.createCandidate(withoutEmpty(values) as unknown as CreateCandidateRequest),
      { success: "Candidate added", failure: "Couldn't add candidate" },
    );
    if (!added) return;
    setShowAddDialog(false);
    refresh();
  };

  const handleDeleteCandidate = async (candidateId: string, name: string) => {
    if (
      !(await confirm({
        title: `Delete ${name}?`,
        description: "This action cannot be undone.",
        confirmText: "Delete",
        variant: "destructive",
      }))
    ) {
      return;
    }
    try {
      setDeletingId(candidateId);
      await candidateSearchService.deleteCandidate(candidateId);
      toast.success("Candidate deleted");
      refresh();
    } catch (err) {
      toast.error(getErrorMessage(err, "Couldn't delete candidate"));
    } finally {
      setDeletingId(null);
    }
  };

  const handleParseResume = async (file: File, addAnyway = false) => {
    try {
      const result = await candidateSearchService.parseResume(file, { addAnyway });
      const candidate = result.data.candidate;
      const name = formatFullName(candidate);

      if (isDraft(candidate)) {
        toast.success(`Draft created for ${name}`, { description: "The resume has no email address. Add it here." });
        handleEditCandidate(candidate.id);
        return true;
      }
      toast.success(`Created candidate ${name} from resume`);
      refresh();
      return true;
    } catch (err) {
      const found = isAxiosError(err) ? err.response?.data?.data : undefined;
      if (found?.similar?.length) {
        setUnsure({ file, similar: found.similar, canAdd: !!found.can_add });
        return true;
      }
      const existingId = found?.existing_candidate_id;
      toast.error(getErrorMessage(err, "The resume could not be read"), {
        action: existingId
          ? { label: "View Candidate", onClick: () => navigate(`/dashboard/candidates/${existingId}`) }
          : undefined,
      });
      return false;
    }
  };

  const exportColumns: CsvColumn<CandidateProfile>[] = [
    { header: "Candidate ID", accessor: (c) => c.candidate_id || c.id },
    {
      header: "Name",
      accessor: (c) => `${c.first_name || ""} ${c.last_name || ""}`.trim(),
    },
    { header: "Email", accessor: (c) => c.user?.email || "" },
    { header: "Phone", accessor: (c) => c.phone || "" },
    { header: "Location", accessor: (c) => c.location || "" },
    {
      header: "Availability",
      accessor: (c) => getStatusLabel("availability", c.availability_status),
    },
    {
      header: "Experience (Yrs)",
      accessor: (c) => c.experience_years ?? "",
    },
    ...(seesPay
      ? [
          { header: "Expected Salary", accessor: (c: CandidateProfile) => c.expected_salary ?? "" },
          {
            header: "Salary Currency",
            accessor: (c: CandidateProfile) => (c.expected_salary ? c.salary_currency : ""),
          },
        ]
      : []),
  ];
  const exportOptions = { name: "Candidates", fileName: "candidates", columns: exportColumns };

  const plural = (count: number) => `${count} candidate${count === 1 ? "" : "s"}`;

  const handleBulkStatus = async (value: string) => {
    const setStatus = (candidate: CandidateRow, status: CandidateRow["status_raw"]) =>
      candidateSearchService.updateCandidate(candidate.id, { availability_status: status });
    const updated = await runBulk(
      selectedCandidates,
      (candidate) => setStatus(candidate, value as CandidateRow["status_raw"]),
      {
        noun: "candidate",
        nameOf: ({ name }) => name,
        verb: "updated",
        undo: async (changed) => {
          await runBulk(changed, (candidate) => setStatus(candidate, candidate.status_raw), {
            noun: "candidate",
            nameOf: ({ name }) => name,
            verb: "put back",
          });
          refresh();
        },
      },
    );
    if (updated > 0) refresh();
  };

  const handleBulkDelete = async (rows: CandidateRow[]) => {
    const confirmed = await confirm({
      title: `Delete ${plural(rows.length)}?`,
      description: "This action cannot be undone. Candidates with submissions are kept.",
      confirmText: "Delete",
      variant: "destructive",
    });
    if (!confirmed) return;
    const deleted = await runBulk(rows, (candidate) => candidateSearchService.deleteCandidate(candidate.id), {
      noun: "candidate",
      nameOf: ({ name }) => name,
      verb: "deleted",
    });
    if (deleted > 0) refresh();
  };

  // Clicking the selected card again shows everyone.
  const toggleCard = (card: CardFilter) => setCardFilter((current) => (current === card ? null : card));

  const tableRows = useMemo(() => candidates.map(toCandidateRow), [candidates]);

  const columns: DataGridColumn<CandidateRow>[] = [
    {
      field: "candidate_id",
      filterable: false,
      headerName: "ID",
      width: 125,
      format: (row) => formatRecordNumber(row.candidate_id, row.id),
      link: candidatePage,
    },
    {
      field: "name",
      filterable: false,
      headerName: "Name",
      width: 180,
      renderCell: (row) => (
        <div className="flex items-center gap-2">
          <button
            onClick={() => handleViewCandidate(row.id)}
            className="font-medium text-blue-600 hover:text-blue-800 hover:underline text-xs whitespace-nowrap overflow-hidden text-ellipsis text-left flex-1"
          >
            {row.name}
          </button>
          {row.is_draft && <ToneBadge tone="yellow">Draft</ToneBadge>}
          {isAllowed(row, "candidate.edit") && (
            <IconButton
              label="Edit Candidate"
              icon={Pencil}
              size="icon-xs"
              onClick={() => handleEditCandidate(row.id)}
            />
          )}
          <IconButton
            label="Delete Candidate"
            icon={Trash2}
            size="icon-xs"
            danger
            // Keeps its place, so the pencils stay in one line.
            className={cn(!isAllowed(row, "candidate.delete") && "invisible")}
            onClick={() => handleDeleteCandidate(row.id, row.name)}
            loading={deletingId === row.id}
          />
        </div>
      ),
    },
    {
      field: "title",
      // Built from work history or the bio, so there is nothing to sort by.
      sortable: false,
      filterable: false,
      headerName: "Title",
      width: 180,
    },
    {
      field: "location",
      headerName: "Location",
      width: 140,
    },
    {
      field: "experience",
      filterable: false,
      headerName: "Experience",
      width: 110,
    },
    {
      field: "status",
      serverField: "availability_status",
      filterLabel: (value) => getStatusLabel("availability", value),
      headerName: "Status",
      width: 110,
      renderCell: (row) => <StatusBadge kind="availability" value={row.status_raw} />,
    },
    ...(seesPay
      ? [
          {
            field: "currentSalary",
            hidden: true,
            serverField: "current_salary",
            filterable: false,
            headerName: "Current Salary",
            width: 130,
          },
          {
            field: "expectedSalary",
            serverField: "salary",
            filterable: false,
            headerName: "Expected Salary",
            width: 140,
          },
        ]
      : []),
    {
      field: "submissions",
      filterable: false,
      headerName: "Submissions",
      width: 110,
    },
    {
      field: "rating",
      hidden: true,
      filterable: false,
      headerName: "Rating",
      width: 90,
      renderCell: (row) => (
        <div className="flex items-center gap-1">
          <Star className="size-4 text-yellow-500 fill-current" />
          <span className="text-foreground/80 font-medium text-xs">{row.rating ?? "—"}</span>
        </div>
      ),
    },
    {
      field: "lastContact",
      hidden: true,
      serverField: "updated_at",
      filterable: false,
      headerName: "Last Updated",
      width: 130,
      format: (row) => row.lastContact && formatDate(row.lastContact),
    },
  ];

  const hasFilters = isFiltered || cardFilter !== null;

  return (
    <div className="space-y-4">
      {/* Header */}
      <PageHeader
        title="Candidates"
        count={totalItems}
        actions={
          <>
            <RefreshButton onClick={refresh} loading={loading} />
            <ExportMenu {...exportOptions} fetchRows={fetchAll} />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <ActionsMenuTrigger />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <SoonMenuItem icon={UserCheck} label="Change Ownership" />
                <SoonMenuItem icon={Send} label="Send to Vendors" />
                <SoonMenuItem icon={Mail} label="Send Hotlist email" />
                <SoonMenuItem icon={Bot} label="AI Recruiter" />
              </DropdownMenuContent>
            </DropdownMenu>
            <Allowed rule="candidate.add">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button>
                    <Plus />
                    Add Candidate
                    <ChevronDown />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onClick={() => setShowAddDialog(true)}>
                    <Pencil />
                    Manual Entry
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => setShowParseDialog(true)}>
                    <Upload />
                    From a Resume
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </Allowed>
          </>
        }
      />

      {/* Navigation Cards */}
      <StatCardGrid
        loading={statsLoading}
        missing={noStats}
        activeId={cardFilter}
        cards={[
          {
            title: "Active Candidates",
            value: (stats?.activeCount ?? 0).toString(),
            icon: CheckCircle,
            tone: "green" as const,
            id: "active",
            onClick: () => toggleCard("active"),
          },
          {
            title: "Available",
            value: (stats?.availableCount ?? 0).toString(),
            icon: User,
            tone: "blue" as const,
            id: "available",
            onClick: () => toggleCard("available"),
          },
          {
            title: "In Interview",
            value: (stats?.interviewingCount ?? 0).toString(),
            icon: CalendarCheck,
            tone: "amber" as const,
            id: "interviewing",
            onClick: () => toggleCard("interviewing"),
          },
          {
            title: "Placed",
            value: (stats?.placedCount ?? 0).toString(),
            icon: Briefcase,
            tone: "purple" as const,
            id: "placed",
            onClick: () => toggleCard("placed"),
          },
          {
            title: "Total Submissions",
            value: (stats?.totalSubmissions ?? 0).toString(),
            icon: FileText,
            tone: "indigo" as const,
            onClick: () => navigate("/dashboard/submissions"),
          },
          {
            title: "Avg Rating",
            value: stats?.avgRating != null ? stats.avgRating.toFixed(1) : "—",
            icon: Star,
            tone: "orange" as const,
          },
        ]}
      />

      {!!stats?.draftCount && (
        <Banner
          tone="warning"
          action={
            <Button variant="outline" size="sm" onClick={() => toggleCard("draft")}>
              {cardFilter === "draft" ? "Show All" : "Show Drafts"}
            </Button>
          }
        >
          {stats.draftCount === 1 ? "1 candidate is a draft" : `${stats.draftCount} candidates are drafts`}, because the
          email address is missing.
        </Banner>
      )}

      {/* Candidates Table */}
      <Card className="border-border shadow-sm overflow-hidden">
        <CardContent className="p-0">
          {loading && totalItems === 0 && !hasFilters ? (
            <TableSkeleton label="Loading candidates" />
          ) : error ? (
            <ErrorState message={error} onRetry={refresh} />
          ) : totalItems === 0 && !loading && !hasFilters ? (
            <EmptyState
              icon={Users}

              title="No candidates found"
            />
          ) : (
            <DataGrid
              rows={tableRows}
              columns={columns}
              onRowClick={(row) => handleViewCandidate(row.id)}
              bulkActions={(selected) => (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => emailEveryone(selected.map((candidate) => candidate.email))}
                  >
                    <Mail />
                    Email
                  </Button>
                  <AllowedRowsButton
                    rows={selected}
                    rule="candidate.edit"
                    onClick={(allowed) => {
                      setSelectedCandidates(allowed);
                      setShowStatusDialog(true);
                    }}
                  >
                    <CheckCircle />
                    Change Status
                  </AllowedRowsButton>
                  <ExportMenu
                    {...exportOptions}
                    fetchRows={() => candidates.filter(({ id }) => selected.some((row) => row.id === id))}
                  />
                  <DeleteSelectedButton rows={selected} rule="candidate.delete" onDelete={handleBulkDelete} />
                </>
              )}
              server={server}
            />
          )}
        </CardContent>
      </Card>

      <BulkUpdateDialog
        open={showStatusDialog}
        onOpenChange={setShowStatusDialog}
        title="Change Status"
        description={`Applies to ${plural(selectedCandidates.length)}.`}
        label="New Status"
        options={AVAILABILITY_OPTIONS}
        onApply={handleBulkStatus}
      />

      {showAddDialog && (
        <ValueFormDialog
          title="Add Candidate"
          description="Create a new candidate profile. They'll appear in your candidate pool immediately."
          confirmText="Save Candidate"
          size="lg"
          fields={fieldsFor(NEW_CANDIDATE_FIELDS, seesPay)}
          record={{ availability_status: "available" }}
          busy={creating}
          onSave={handleCreateCandidate}
          onClose={() => setShowAddDialog(false)}
        />
      )}

      {/* Parse Resume Dialog */}
      {showParseDialog && (
        <AiImportDialog
          title="Create Candidate from a Resume"
          description="Upload a resume. AI picks out the details and creates the candidate for you."
          label="Resume File"
          steps={RESUME_IMPORT_STEPS}
          submitLabel="Add Candidate"
          onClose={() => setShowParseDialog(false)}
          onSubmitFile={(file) => handleParseResume(file)}
        />
      )}
      {unsure && (
        <SimilarCandidatesDialog
          {...unsure}
          onAdd={async () => {
            if (await handleParseResume(unsure.file, true)) setUnsure(undefined);
          }}
          onReplaced={() => {
            setUnsure(undefined);
            refresh();
          }}
          onClose={() => setUnsure(undefined)}
        />
      )}
    </div>
  );
};

export default Candidates;
