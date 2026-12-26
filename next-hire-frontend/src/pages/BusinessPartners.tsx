import { Allowed } from "@/components/shared/Allowed";
import { DeleteSelectedButton } from "@/components/shared/AllowedRowsButton";
import { RefreshButton } from "@/components/shared/RefreshButton";
import { IconButton } from "@/components/shared/IconButton";
import { ActionsMenuTrigger } from "@/components/ActionsMenuTrigger";
import { ExportMenu } from "@/components/shared/ExportMenu";
import { formatDate } from "@/lib/format";
import { StatCardGrid } from "@/components/shared/StatCard";
import { RemovableChip } from "@/components/shared/RemovableChip";
import { NO_OPEN_WORK, OpenWorkChip } from "@/components/team/OpenWorkFilter";
import { useUrlFilters } from "@/hooks/useUrlFilters";
import { PageHeader } from "@/components/shared/PageHeader";
import { partnerTypeOf, getStatusLabel } from "@/lib/status";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { useState } from "react";
import { toast } from "sonner";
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
  Building2,
  Users,
  UserCheck,
  Truck,
  TrendingUp,
  Share2,
  Mail,
  Phone,
  Globe,
  Import,
  Pencil,
  Bot,
  ExternalLink,
} from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { useBusinessPartnerStats, useBusinessPartnerManagement } from "@/hooks/useBusinessPartners";
import {
  businessPartnerService,
  type BusinessPartner,
  type BusinessPartnerStatus,
  type CreateBusinessPartnerRequest,
} from "@/services/businessPartnerService";
import { type CsvColumn } from "@/utils/csv";
import BusinessPartnerFormDialog from "@/components/BusinessPartnerFormDialog";
import { BulkUpdateDialog } from "@/components/BulkUpdateDialog";
import { SoonMenuItem } from "@/components/SoonMenuItem";
import { useServerTable } from "@/hooks/useServerTable";
import { emailEveryone, runBulk } from "@/lib/bulk";
import { EmptyState, ErrorState } from "@/components/shared/States";
import { useConfirm } from "@/hooks/use-confirm";
import { TableSkeleton } from "@/components/Skeletons";

type CardFilter = "lead" | "client" | "vendor" | "active";

// What each summary card shows in the table when clicked.
const CARD_FILTERS: Record<CardFilter, Record<string, string>> = {
  lead: { partner_type: "lead" },
  client: { partner_type: "client" },
  vendor: { partner_type: "vendor" },
  active: { status: "active" },
};

const PARTNER_STATUS_OPTIONS = [
  { value: "active", label: "Active" },
  { value: "prospect", label: "Prospect" },
  { value: "inactive", label: "Inactive" },
  { value: "on_hold", label: "On Hold" },
];

const partnerPage = (partner: BusinessPartner) => `/dashboard/business-partners/${partner.id}`;

const BusinessPartners = () => {
  const navigate = useNavigate();
  const confirm = useConfirm();

  const [activeCardFilter, setActiveCardFilter] = useState<CardFilter | null>(null);
  const { filters, clearFilters: clearOpenWork } = useUrlFilters(NO_OPEN_WORK);
  const {
    rows: businessPartners,
    totalItems,
    loading,
    error,
    isFiltered,
    refresh: refreshList,
    fetchAll,
    server,
  } = useServerTable<BusinessPartner>({
    endpoint: "/business-partners",
    rowsKey: "businessPartners",
    params: {
      ...(activeCardFilter && CARD_FILTERS[activeCardFilter]),
      open_work_of: filters.open_work_of || undefined,
    },
  });

  const { stats, loading: statsLoading, missing: noStats, refresh: refreshStats } = useBusinessPartnerStats();
  const refresh = () => {
    refreshList();
    refreshStats();
  };

  const { createBusinessPartner } = useBusinessPartnerManagement();

  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [showUpdateStatus, setShowUpdateStatus] = useState(false);
  // The partners that the open "update status" dialog applies to.
  const [selectedPartners, setSelectedPartners] = useState<BusinessPartner[]>([]);

  const handleCreatePartner = async (data: CreateBusinessPartnerRequest) => {
    const created = await createBusinessPartner(data);
    if (created) {
      refresh();
      return true;
    }
    return false;
  };

  const handleBulkDelete = async (partners: BusinessPartner[]) => {
    const confirmed = await confirm({
      title: `Delete ${partners.length} selected business partner${partners.length > 1 ? "s" : ""}?`,
      description: "Their contacts are deleted too. Their jobs and placements stay. This can't be undone.",
      confirmText: "Delete",
      variant: "destructive",
    });
    if (!confirmed) return;

    const deleted = await runBulk(partners, (partner) => businessPartnerService.deleteBusinessPartner(partner.id), {
      noun: "business partner",
      nameOf: ({ name }) => name,
      verb: "deleted",
    });
    if (deleted > 0) {
      refresh();
    }
  };

  const exportColumns: CsvColumn<BusinessPartner>[] = [
    { header: "BP #", accessor: (p) => p.business_partner_number },
    { header: "Company Name", accessor: (p) => p.name },
    { header: "Type", accessor: (p) => businessPartnerService.getPartnerType(p) },
    { header: "Status", accessor: (p) => getStatusLabel("partner", p.status) },
    { header: "Location", accessor: (p) => [p.city, p.state].filter(Boolean).join(", ") },
    { header: "Email", accessor: (p) => p.primary_email || "" },
    { header: "Phone", accessor: (p) => p.primary_phone || "" },
    { header: "Website", accessor: (p) => p.website || "" },
    { header: "Source", accessor: (p) => businessPartnerService.getSourceLabel(p.source) },
    { header: "Created", accessor: (p) => formatDate(p.created_at) },
  ];

  const exportOptions = {
    fetchRows: fetchAll,
    columns: exportColumns,
    fileName: "business-partners",
    name: "Business partners",
  };

  // "Share contacts": copies the selected partners' (or, with none selected,
  // every matching partner's) contact details to the clipboard.
  const shareContacts = async (targets: BusinessPartner[]) => {
    if (!targets.length) {
      toast.error("No business partners to share");
      return;
    }
    const text = targets.map((p) => [p.name, p.primary_email, p.primary_phone].filter(Boolean).join(" · ")).join("\n");
    await navigator.clipboard.writeText(text);
    toast.success(`Copied contact info for ${targets.length} partner${targets.length > 1 ? "s" : ""}`);
  };

  // "Send bulk email": opens the user's mail client addressed to every
  // selected (or, with none selected, every matching) partner.
  const emailPartners = (targets: BusinessPartner[]) => emailEveryone(targets.map((partner) => partner.primary_email));

  const handleBulkStatus = async (value: string) => {
    const setStatus = (partner: BusinessPartner, status: BusinessPartnerStatus) =>
      businessPartnerService.updateBusinessPartner(partner.id, { status });
    const updated = await runBulk(selectedPartners, (partner) => setStatus(partner, value as BusinessPartnerStatus), {
      noun: "business partner",
      nameOf: ({ name }) => name,
      verb: "updated",
      undo: async (changed) => {
        await runBulk(changed, (partner) => setStatus(partner, partner.status), {
          noun: "business partner",
          nameOf: ({ name }) => name,
          verb: "put back",
        });
        refresh();
      },
    });
    if (updated > 0) refresh();
  };

  // Stats come from a dedicated hook — stable regardless of list filters
  const totalPartners = stats?.totalPartners || 0;
  const leads = stats?.leads || 0;
  const clients = stats?.clients || 0;
  const vendors = stats?.vendors || 0;
  const activePartners = stats?.activePartners || 0;

  const handleClearFilter = () => setActiveCardFilter(null);
  const showAll = () => {
    handleClearFilter();
    clearOpenWork();
  };

  const handleViewDetails = (partnerId: string) => {
    navigate(`/dashboard/business-partners/${partnerId}`);
  };

  const navigationCards = [
    {
      id: "all",
      title: "Total Partners",
      value: totalPartners.toString(),
      icon: Building2,
      tone: "blue" as const,
      onClick: showAll,
    },
    {
      id: "lead",
      title: "Leads",
      value: leads.toString(),
      icon: TrendingUp,
      tone: "green" as const,
      onClick: () => setActiveCardFilter("lead"),
    },
    {
      id: "client",
      title: "Clients",
      value: clients.toString(),
      icon: UserCheck,
      tone: "purple" as const,
      onClick: () => setActiveCardFilter("client"),
    },
    {
      id: "vendor",
      title: "Vendors",
      value: vendors.toString(),
      icon: Truck,
      tone: "orange" as const,
      onClick: () => setActiveCardFilter("vendor"),
    },
    {
      id: "active",
      title: "Active",
      value: activePartners.toString(),
      icon: Users,
      tone: "emerald" as const,
      onClick: () => setActiveCardFilter("active"),
    },
  ];

  const columns: DataGridColumn<BusinessPartner>[] = [
    {
      field: "business_partner_number",
      filterable: false,
      headerName: "BP #",
      width: 80,
      link: partnerPage,
    },
    {
      field: "name",
      filterable: false,
      headerName: "Company Name",
      width: 200,
      renderCell: (row) => (
        <div className="flex items-center gap-2">
          <div className="flex flex-col flex-1">
            <Link
              to={`/dashboard/business-partners/${row.id}`}
              className="font-medium text-foreground hover:text-blue-600 hover:underline"
            >
              {row.name}
            </Link>
            <span className="text-xs text-muted-foreground">{row.domain}</span>
          </div>
          <Allowed rule="client.manage" on={row}>
            <IconButton
              label="Edit Business Partner"
              icon={Pencil}
              size="icon-xs"
              onClick={() => navigate(`/dashboard/business-partners/${row.id}?edit=true`)}
            />
          </Allowed>
        </div>
      ),
    },
    {
      field: "type",
      // Worked out from several fields, so there is no single value to sort by.
      sortable: false,
      filterable: false,
      headerName: "Type",
      width: 120,
      renderCell: (row) => <StatusBadge kind="partnerType" value={partnerTypeOf(row)} />,
    },
    {
      field: "status",
      filterLabel: (value) => getStatusLabel("partner", value as BusinessPartnerStatus),
      headerName: "Status",
      width: 80,
      renderCell: (row) => <StatusBadge kind="partner" value={row.status} />,
    },
    {
      field: "city",
      headerName: "Location",
      width: 120,
      format: (row) => [row.city, row.state].filter(Boolean).join(", "),
    },
    {
      field: "primary_email",
      filterable: false,
      headerName: "Contact",
      width: 180,
      renderCell: (row) => (
        <div className="flex flex-col gap-1">
          {row.primary_email && (
            <a
              href={`mailto:${row.primary_email}`}
              className="flex items-center gap-1 text-blue-600 hover:text-blue-800 text-xs"
            >
              <Mail className="size-4" />
              <span className="truncate">{row.primary_email}</span>
            </a>
          )}
          {row.primary_phone && (
            <a
              href={`tel:${row.primary_phone}`}
              className="flex items-center gap-1 text-green-600 hover:text-green-800 text-xs"
            >
              <Phone className="size-4" />
              <span>{row.primary_phone}</span>
            </a>
          )}
          {!row.primary_email && !row.primary_phone && "—"}
        </div>
      ),
    },
    {
      field: "website",
      hidden: true,
      filterable: false,
      headerName: "Website",
      width: 120,
      renderCell: (row) =>
        row.website ? (
          <a
            href={row.website}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1 text-blue-600 hover:text-blue-800 text-xs hover:underline"
          >
            <Globe className="size-4" />
            <span>Visit</span>
            <ExternalLink className="size-4" />
          </a>
        ) : (
          "—"
        ),
    },
    {
      field: "source",
      hidden: true,
      filterLabel: (value) => businessPartnerService.getSourceLabel(value as BusinessPartner["source"]),
      headerName: "Source",
      width: 100,
      format: (row) => row.source && businessPartnerService.getSourceLabel(row.source),
    },
    {
      field: "created_at",
      hidden: true,
      filterable: false,
      headerName: "Created",
      width: 100,
      format: (row) => formatDate(row.created_at),
    },
    {
      field: "last_activity_at",
      filterable: false,
      headerName: "Last Activity",
      width: 100,
      format: (row) => formatDate(row.last_activity_at),
    },
  ];

  const hasFilters = isFiltered || activeCardFilter !== null || filters.open_work_of !== "";

  return (
    <div className="space-y-4">
      {/* Header */}
      <PageHeader
        title="Business Partners"
        description="Manage client relationships and partnerships"
        badges={
          <>
            <OpenWorkChip personId={filters.open_work_of} onRemove={clearOpenWork} />
            {activeCardFilter && (
              <RemovableChip
                label={{ lead: "Leads", client: "Clients", vendor: "Vendors", active: "Active" }[activeCardFilter]}
                onRemove={handleClearFilter}
              />
            )}
          </>
        }
        actions={
          <>
            <RefreshButton onClick={refresh} loading={loading} />
            <ExportMenu {...exportOptions} />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <ActionsMenuTrigger />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={async () => shareContacts(await fetchAll())}>
                  <Share2 />
                  Copy All Contacts
                </DropdownMenuItem>
                <DropdownMenuItem onClick={async () => emailPartners(await fetchAll())}>
                  <Mail />
                  Email Everyone
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <Allowed rule="client.create">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button>
                    <Plus />
                    Add Business Partner
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onClick={() => setShowCreateDialog(true)}>
                    <Pencil />
                    Manual Entry
                  </DropdownMenuItem>
                  <SoonMenuItem icon={Import} label="Import from File" />
                  <SoonMenuItem icon={Bot} label="AI Assistant" />
                  <SoonMenuItem icon={Mail} label="From Business Card" />
                </DropdownMenuContent>
              </DropdownMenu>
            </Allowed>
          </>
        }
      />

      {/* Navigation Cards */}
      <StatCardGrid
        cards={navigationCards}
        activeId={activeCardFilter ?? "all"}
        loading={statsLoading && !stats}
        missing={noStats}
      />

      {/* Data Table */}
      <Card className="border-border shadow-sm overflow-hidden">
        <CardContent className="p-0">
          {loading && totalItems === 0 && !hasFilters ? (
            <TableSkeleton label="Loading business partners" />
          ) : error ? (
            // Error state
            <ErrorState message={error} onRetry={refresh} />
          ) : totalItems === 0 && !loading && !hasFilters ? (
            // Empty state
            <EmptyState
              icon={Building2}

              title="No business partners found"

              description="Get started by adding your first business partner."
              action={
                <Allowed rule="client.create">
                  <Button onClick={() => setShowCreateDialog(true)}>
                    <Plus />
                    Add Business Partner
                  </Button>
                </Allowed>
              }
            />
          ) : (
            <DataGrid
              rows={businessPartners}
              columns={columns}
              onRowClick={(row) => handleViewDetails(row.id)}
              bulkActions={(partners) => (
                <>
                  <Button variant="outline" size="sm" onClick={() => shareContacts(partners)}>
                    <Share2 />
                    Copy Contacts
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => emailPartners(partners)}>
                    <Mail />
                    Email
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setSelectedPartners(partners);
                      setShowUpdateStatus(true);
                    }}
                  >
                    <UserCheck />
                    Update Status
                  </Button>
                  <ExportMenu {...exportOptions} fetchRows={() => partners} />
                  <DeleteSelectedButton rows={partners} rule="client.delete" onDelete={handleBulkDelete} />
                </>
              )}
              server={server}
            />
          )}
        </CardContent>
      </Card>

      <BusinessPartnerFormDialog
        open={showCreateDialog}
        onOpenChange={setShowCreateDialog}
        mode="create"
        onSubmit={handleCreatePartner}
      />

      <BulkUpdateDialog
        open={showUpdateStatus}
        onOpenChange={setShowUpdateStatus}
        title="Update Partner Status"
        description={`Applies to ${selectedPartners.length} selected partner${selectedPartners.length === 1 ? "" : "s"}.`}
        label="New Status"
        options={PARTNER_STATUS_OPTIONS}
        onApply={handleBulkStatus}
      />
    </div>
  );
};

export default BusinessPartners;
