import { CardListSkeleton, Loaded } from "@/components/Skeletons";
import { formatCurrency, formatYears } from "@/lib/format";
import { IconLine } from "@/components/shared/Facts";
import { EmptyState, ErrorState } from "@/components/shared/States";
import { RefreshButton } from "@/components/shared/RefreshButton";
import { statusOptions } from "@/lib/status";
import { FilterBar, ALL } from "@/components/shared/FilterBar";
import { useUrlFilters } from "@/hooks/useUrlFilters";
import { PageHeader } from "@/components/shared/PageHeader";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { RowActionsTrigger } from "@/components/ActionsMenuTrigger";
import { useEffect, useState } from "react";
import { ListPagination } from "@/components/ui/list-pagination";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { Briefcase, Banknote, Pencil, MapPin, Plus, Trash2, User, Tag } from "lucide-react";
import { useVendorCandidates } from "@/hooks/useVendor";
import type { Candidate, CreateCandidateRequest } from "@/services/vendorService";
import { ValueFormDialog } from "@/components/shared/ValueFormDialog";
import { NEW_POOL_CANDIDATE_FIELDS, POOL_CANDIDATE_FIELDS } from "@/lib/candidateFields";
import { withoutEmpty } from "@/lib/valueForm";
import { useConfirm } from "@/hooks/use-confirm";

const DEFAULT_FILTERS = { search: "", skills: "", availability: ALL };

const toQuery = (filters: typeof DEFAULT_FILTERS) => ({
  page: 1,
  limit: 12,
  search: filters.search || undefined,
  skills: filters.skills || undefined,
  availability_status:
    filters.availability === ALL ? undefined : (filters.availability as Candidate["availability_status"]),
});

const VendorCandidates = () => {
  const { filters: chosen, setFilters, clearFilters } = useUrlFilters(DEFAULT_FILTERS);
  const confirm = useConfirm();

  const {
    candidates,
    loading,
    error,
    pagination,
    filters,
    searchCandidates,
    refresh,
    createCandidate,
    updateCandidate,
    deleteCandidate,
    busy,
  } = useVendorCandidates(toQuery(chosen));

  useEffect(() => {
    searchCandidates(toQuery(chosen));
  }, [chosen, searchCandidates]);

  /** The candidate being edited, or "new" while adding one. */
  const [editing, setEditing] = useState<Candidate | "new" | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const handleSave = async (values: Record<string, unknown>) => {
    const saved =
      editing === "new"
        ? await createCandidate(withoutEmpty(values) as unknown as CreateCandidateRequest)
        : await updateCandidate(editing!.id, values);
    if (saved) setEditing(null);
  };

  const handleDeleteCandidate = async (candidate: Candidate) => {
    const name = `${candidate.first_name} ${candidate.last_name}`.trim();
    if (
      !(await confirm({
        title: `Remove ${name || "this candidate"} from your pool?`,
        description: "This action cannot be undone.",
        confirmText: "Remove",
        variant: "destructive",
      }))
    ) {
      return;
    }

    setDeletingId(candidate.id);
    try {
      await deleteCandidate(candidate.id);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Candidate Pool"
        description="Maintain profiles for the talent you represent."
        actions={
          <>
            <RefreshButton loading={loading} onClick={() => refresh()} />
            <Button onClick={() => setEditing("new")}>
              <Plus />
              Add Candidate
            </Button>
          </>
        }
      />

      <FilterBar
        search={{
          value: chosen.search,
          onChange: (search) => setFilters({ search }),
          placeholder: "Search by name or location...",
        }}
        filters={[
          {
            type: "text",
            label: "Skills",
            icon: Tag,
            value: chosen.skills,
            onChange: (skills) => setFilters({ skills }),
          },
          {
            label: "Availability",
            allLabel: "All Availability",
            value: chosen.availability,
            onChange: (availability) => setFilters({ availability }),
            options: statusOptions("availability"),
          },
        ]}
        onClear={clearFilters}
      />

      <Card>
        <CardHeader>
          <CardTitle>
            Candidates <Loaded when={!loading || pagination.totalItems > 0}>({pagination.totalItems})</Loaded>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <CardListSkeleton label="Loading candidates" className="grid grid-cols-1 gap-4 space-y-0 md:grid-cols-2" />
          ) : error ? (
            <ErrorState message={error} onRetry={refresh} />
          ) : candidates.length === 0 ? (
            <EmptyState
              icon={User}
              title="You haven't added any candidates yet"
              action={
                <Button className="mt-4" onClick={() => setEditing("new")}>
                  Add Candidate
                </Button>
              }
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {candidates.map((candidate) => (
                <div key={candidate.id} className="border rounded-xl p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 break-words">
                      <h3 className="text-base font-semibold text-foreground">
                        {candidate.first_name} {candidate.last_name}
                      </h3>
                      <p className="text-sm text-muted-foreground">
                        {candidate.email || candidate.user?.email || "Email not available"}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <StatusBadge kind="availability" value={candidate.availability_status} />
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <RowActionsTrigger disabled={deletingId === candidate.id} />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onClick={() => setEditing(candidate)}>
                            <Pencil />
                            Edit
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem variant="destructive" onClick={() => handleDeleteCandidate(candidate)}>
                            <Trash2 />
                            Delete
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-4 text-sm text-foreground/80">
                    <IconLine icon={MapPin}>{candidate.location}</IconLine>
                    <IconLine icon={Briefcase}>{formatYears(candidate.experience_years)}</IconLine>
                    <IconLine icon={Banknote}>
                      {candidate.expected_salary &&
                        `Expects ${formatCurrency(Number(candidate.expected_salary), candidate.salary_currency)}`}
                    </IconLine>
                  </div>
                  {candidate.skills && candidate.skills.length > 0 && (
                    <div className="mt-3">
                      <p className="text-xs font-semibold text-muted-foreground uppercase">Skills</p>
                      <div className="flex flex-wrap gap-1 mt-1">
                        {candidate.skills.slice(0, 6).map((skill) => (
                          <Badge key={skill} variant="outline">
                            {skill}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {pagination.totalPages > 1 && (
            <ListPagination
              page={pagination.currentPage}
              pageSize={pagination.itemsPerPage}
              totalItems={pagination.totalItems}
              onPageChange={(page) => searchCandidates({ ...filters, page })}
            />
          )}
        </CardContent>
      </Card>

      {editing && (
        <ValueFormDialog
          {...(editing === "new"
            ? {
                title: "Add Candidate",
                description: "Capture the candidate information you want to manage.",
                confirmText: "Save Candidate",
                fields: NEW_POOL_CANDIDATE_FIELDS,
              }
            : {
                title: "Edit Candidate",
                description: `Update what you know about ${editing.email || editing.user?.email || "this candidate"}.`,
                confirmText: "Save Changes",
                fields: POOL_CANDIDATE_FIELDS,
                record: editing,
              })}
          size="lg"
          busy={busy}
          onSave={handleSave}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
};

export default VendorCandidates;
