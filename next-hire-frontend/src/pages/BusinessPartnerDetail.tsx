import { isAllowed } from "@/lib/access";
import { useGoBack } from "@/hooks/useGoBack";
import { PartnerNews } from "@/components/partner/PartnerNews";
import { PartnerContactsTab } from "@/components/partner/PartnerContactsTab";
import {
  PartnerActivityTab,
  PartnerJobsTab,
  PartnerOverviewTab,
  PartnerSnapshotTab,
} from "@/components/partner/PartnerInfoTabs";
import { ReassignDialog } from "@/components/shared/FormDialog";
import { useBusinessPartnerDetails } from "@/hooks/useBusinessPartners";
import { FindById } from "@/components/shared/FindById";
import { DetailHeader } from "@/components/shared/DetailHeader";
import { RecordError } from "@/components/shared/States";
import { partnerTypeOf } from "@/lib/status";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { useState, useEffect } from "react";
import { useParams, useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { useConfirm } from "@/hooks/use-confirm";
import { Button } from "@/components/ui/button";
import { AgentsOfRecord } from "@/components/automation/reports/RecordAgentsCard";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Mail, Pencil, Share2, UserCog, Newspaper, Trash2 } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import BusinessPartnerFormDialog from "@/components/BusinessPartnerFormDialog";
import { NotesPanel } from "@/components/NotesPanel";
import { DocumentsPanel } from "@/components/DocumentsPanel";
import { useBusinessPartner, useBusinessPartnerManagement } from "@/hooks/useBusinessPartners";
import { businessPartnerService, UpdateBusinessPartnerRequest } from "@/services/businessPartnerService";
import { formatCurrency } from "@/lib/format";
import { ActionsMenuTrigger, RowActionsTrigger } from "@/components/ActionsMenuTrigger";
import { DetailSkeleton } from "@/components/Skeletons";
import { TasksPanel } from "@/components/TasksPanel";
import { useAccess } from "@/hooks/useAccess";

const BusinessPartnerDetail = () => {
  const { seesPay } = useAccess();
  const { id } = useParams();
  const navigate = useNavigate();
  const goBack = useGoBack("/dashboard/business-partners");
  const confirm = useConfirm();
  const [searchParams, setSearchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState("overview");

  const [showEditDialog, setShowEditDialog] = useState(false);

  const { businessPartner: partner, loading, error, errorStatus, refresh } = useBusinessPartner(id || "");
  const { updateBusinessPartner, deleteBusinessPartner, loading: saving } = useBusinessPartnerManagement();

  const {
    detailStats,
    refreshStats,
    activity,
    revenueTrend,
    partnerJobs,
    contacts,
    loading: loadingPart,
    refreshContacts,
  } = useBusinessPartnerDetails(partner?.id);

  const [reassigning, setReassigning] = useState(false);

  const handleReassign = async (assigned_to: string) => {
    if (partner && (await updateBusinessPartner(partner.id, { assigned_to }))) {
      setReassigning(false);
      refresh();
    }
  };

  // Auto-open edit dialog when navigated here with ?edit=true (from the list page's edit icon)
  useEffect(() => {
    if (searchParams.get("edit") === "true" && partner) {
      setShowEditDialog(true);
      const next = new URLSearchParams(searchParams);
      next.delete("edit");
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams, partner]);

  const handleUpdatePartner = async (data: UpdateBusinessPartnerRequest) => {
    if (!id) return false;
    const updated = await updateBusinessPartner(id, data);
    if (updated) {
      refresh();
      return true;
    }
    return false;
  };

  const handleArchivePartner = async () => {
    if (!id || !partner) return;
    if (
      !(await confirm({
        title: `Delete ${partner.name}?`,
        description: "Its contacts are deleted too. Its jobs and placements stay. This can't be undone.",
        confirmText: "Delete",
        variant: "destructive",
      }))
    ) {
      return;
    }
    const success = await deleteBusinessPartner(id);
    if (success) {
      navigate("/dashboard/business-partners");
    }
  };

  const handleEmail = () => {
    if (!partner?.primary_email) {
      toast.error("No email address on file for this partner");
      return;
    }
    window.location.href = `mailto:${partner.primary_email}`;
  };

  const handleShare = async () => {
    if (!partner) return;
    const text = [
      partner.name,
      partner.business_partner_number,
      partner.primary_email,
      partner.primary_phone,
      partner.website,
    ]
      .filter(Boolean)
      .join("\n");
    await navigator.clipboard.writeText(text);
    toast.success("Contact info copied to clipboard");
  };

  if (loading) {
    return <DetailSkeleton label="Loading business partner" />;
  }

  if (!partner) {
    return (
      <RecordError
        what="business partner"
        error={error}
        errorStatus={errorStatus}
        action={
          <Button onClick={() => navigate("/dashboard/business-partners")} className="mt-4">
            Back to Business Partners
          </Button>
        }
      />
    );
  }

  const partnerStats = [
    { label: "Active Jobs", value: String(detailStats?.activeJobs ?? "—") },
    { label: "Total Placements", value: String(detailStats?.totalPlacements ?? "—") },
    ...(seesPay
      ? [
          {
            label: "Revenue Generated",
            value: !detailStats
              ? "—"
              : detailStats.revenueCurrency
                ? formatCurrency(detailStats.revenueGenerated, detailStats.revenueCurrency)
                : "Mixed",
          },
        ]
      : []),
    { label: "Total Contacts", value: String(detailStats?.totalContacts ?? "—") },
  ];

  const mayManage = isAllowed(partner, "client.manage");

  return (
    <div className="space-y-4">
      {/* Header */}
      <DetailHeader
        recordId={partner.business_partner_number}
        title={partner.name}
        badges={
          <>
            <StatusBadge kind="partnerType" value={partnerTypeOf(partner)} />
            <StatusBadge kind="partner" value={partner.status} />
          </>
        }
        onBack={goBack}
        actions={
          <>
            <FindById
              noun="business partner"
              endpoint="/business-partners"
              rowsKey="businessPartners"
              idField="business_partner_number"
              path="/dashboard/business-partners"
            />
            <Button variant="outline" size="sm" onClick={handleEmail}>
              <Mail />
              Email
            </Button>
            <Button variant="outline" size="sm" onClick={handleShare}>
              <Share2 />
              Share
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <ActionsMenuTrigger />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                <DropdownMenuItem disabled={!mayManage} onClick={() => setShowEditDialog(true)}>
                  <Pencil />
                  Edit Partner
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => setActiveTab("whats-new")}>
                  <Newspaper />
                  What's New
                </DropdownMenuItem>
                <DropdownMenuItem disabled={!mayManage} onClick={() => setReassigning(true)}>
                  <UserCog />
                  Change Assignment
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            {isAllowed(partner, "client.delete") && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <RowActionsTrigger />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem variant="destructive" disabled={saving} onClick={handleArchivePartner}>
                    <Trash2 />
                    Delete Partner
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </>
        }
        figures={partnerStats}
        figuresLoading={loadingPart.stats}
      />

      {/* Main Content Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList>
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="contacts">Contacts</TabsTrigger>
          <TabsTrigger value="activity">Activity</TabsTrigger>
          <TabsTrigger value="tasks">Tasks</TabsTrigger>
          <TabsTrigger value="documents">Documents</TabsTrigger>
          <TabsTrigger value="notes">Notes</TabsTrigger>
          <TabsTrigger value="snapshot">Client Snapshot</TabsTrigger>
          <TabsTrigger value="whats-new">What's New</TabsTrigger>
        </TabsList>

        <TabsContent value="overview">
          <PartnerOverviewTab partner={partner} activity={activity} loading={loadingPart.activity} />
          <AgentsOfRecord module="client" recordId={partner.id} className="mt-6" />
        </TabsContent>

        <TabsContent value="contacts">
          <PartnerContactsTab
            partnerId={partner.id}
            contacts={contacts}
            canEdit={mayManage}
            loading={loadingPart.contacts}
            onChanged={() => {
              refreshContacts();
              refreshStats();
            }}
          />
        </TabsContent>

        <TabsContent value="activity">
          <PartnerActivityTab activity={activity} loading={loadingPart.activity} />
        </TabsContent>

        <TabsContent value="tasks">
          <TasksPanel
            title="Tasks"
            scope={{ business_partner_id: partner.id }}
            emptyText="No tasks for this partner yet."
          />
        </TabsContent>

        <TabsContent value="documents">
          <DocumentsPanel
            canEdit={mayManage}
            title="Partner Documents"
            documents={partner.attachments || []}
            onUpload={async (data) => {
              await businessPartnerService.addAttachment(partner.id, data);
              refresh();
            }}
            onDelete={async (attachmentId) => {
              await businessPartnerService.deleteAttachment(partner.id, attachmentId);
              refresh();
            }}
          />
        </TabsContent>

        <TabsContent value="notes">
          <NotesPanel
            canEdit={mayManage}
            title="Partner Notes"
            description="Notes and feedback about this business relationship"
            notes={partner.notes_history || []}
            onAdd={async (data) => {
              await businessPartnerService.addNote(partner.id, data);
              refresh();
            }}
            onUpdate={async (noteId, data) => {
              await businessPartnerService.updateNote(partner.id, noteId, data);
              refresh();
            }}
            onDelete={async (noteId) => {
              await businessPartnerService.deleteNote(partner.id, noteId);
              refresh();
            }}
          />
        </TabsContent>

        <TabsContent value="snapshot">
          <PartnerSnapshotTab revenue={revenueTrend} loading={loadingPart.revenue} />
        </TabsContent>

        <TabsContent value="whats-new" className="space-y-4">
          {mayManage && <PartnerNews partnerId={partner.id} />}
          <PartnerJobsTab jobs={partnerJobs} loading={loadingPart.jobs} />
        </TabsContent>
      </Tabs>

      {/* Edit Partner Dialog */}
      <BusinessPartnerFormDialog
        open={showEditDialog}
        onOpenChange={setShowEditDialog}
        mode="edit"
        initialData={partner}
        onSubmit={handleUpdatePartner}
      />

      {reassigning && (
        <ReassignDialog
          description="Choose the account manager for this partner."
          currentId={partner.assigned_to}
          busy={saving}
          onReassign={handleReassign}
          onClose={() => setReassigning(false)}
        />
      )}
    </div>
  );
};

export default BusinessPartnerDetail;
