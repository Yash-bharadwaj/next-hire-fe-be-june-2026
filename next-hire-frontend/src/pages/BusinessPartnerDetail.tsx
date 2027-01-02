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
import { useMemo, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { useConfirm } from "@/hooks/use-confirm";
import { Button } from "@/components/ui/button";
import { AssignToAgentMenu } from "@/components/automation/reports/AssignToAgentMenu";
import { PageAgents } from "@/components/automation/reports/PageAgents";
import { RecordAgentsCard } from "@/components/automation/reports/RecordAgentsCard";
import { useRecordAgents } from "@/components/automation/reports/useRecordAgents";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Mail, Share2, UserCog, Newspaper, Trash2 } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { EditButtons, EditBar } from "@/components/shared/RecordEdit";
import { NotesPanel } from "@/components/NotesPanel";
import { DocumentsPanel } from "@/components/DocumentsPanel";
import { useBusinessPartner, useBusinessPartnerManagement } from "@/hooks/useBusinessPartners";
import { businessPartnerService, UpdateBusinessPartnerRequest } from "@/services/businessPartnerService";
import { formatCurrency } from "@/lib/format";
import { ActionsMenuTrigger, RowActionsTrigger } from "@/components/ActionsMenuTrigger";
import { DetailSkeleton } from "@/components/Skeletons";
import { TasksPanel } from "@/components/TasksPanel";
import { useAccess } from "@/hooks/useAccess";
import { useAction } from "@/hooks/useAction";
import { useRecordEdit, type RecordRow } from "@/hooks/useRecordEdit";
import { CONTACT_LIST, PARTNER_FIELDS, saveContacts } from "@/lib/partnerFields";

const LISTS = { contacts: CONTACT_LIST };

const BusinessPartnerDetail = () => {
  const { seesPay } = useAccess();
  const { id } = useParams();
  const navigate = useNavigate();
  const goBack = useGoBack("/dashboard/business-partners");
  const confirm = useConfirm();
  const [activeTab, setActiveTab] = useState("overview");
  const agents = useRecordAgents("client", id);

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

  const { run } = useAction();
  const record = useMemo(() => partner && { ...partner, contacts }, [partner, contacts]);
  const edit = useRecordEdit({
    record: record ?? undefined,
    fieldsOf: () => PARTNER_FIELDS,
    allFields: PARTNER_FIELDS,
    lists: LISTS,
    mayEdit: isAllowed(partner, "client.manage"),
    onSave: async ({ contacts: changedContacts, ...changes }) => {
      if (
        Object.keys(changes).length > 0 &&
        !(await updateBusinessPartner(id!, changes as UpdateBusinessPartnerRequest))
      )
        return false;
      const saved =
        !changedContacts ||
        (await run(
          async () => {
            await saveContacts(id!, contacts, edit.rowsOf("contacts") as RecordRow[]);
            return true;
          },
          { success: "Contacts updated", failure: "Couldn't save the contacts" },
        ));
      await Promise.all([refresh(), refreshContacts(), refreshStats()]);
      return Boolean(saved);
    },
  });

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
        onBack={() => void edit.leave(goBack)}
        actions={
          <EditButtons label="Edit Partner" mayEdit={mayManage} edit={edit}>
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
                <DropdownMenuItem onClick={() => setActiveTab("whats-new")}>
                  <Newspaper />
                  What's New
                </DropdownMenuItem>
                <DropdownMenuItem disabled={!mayManage} onClick={() => setReassigning(true)}>
                  <UserCog />
                  Change Assignment
                </DropdownMenuItem>
                <AssignToAgentMenu agents={agents} onChosen={(tab = "overview") => setActiveTab(tab)} />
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
          </EditButtons>
        }
        figures={partnerStats}
        figuresLoading={loadingPart.stats}
      />

      <EditBar edit={edit} parts="Notes, tasks and documents" />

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
          <PartnerOverviewTab partner={partner} edit={edit} activity={activity} loading={loadingPart.activity} />
          <RecordAgentsCard agents={agents} className="mt-6" />
        </TabsContent>

        <TabsContent value="contacts">
          <PartnerContactsTab
            partnerId={partner.id}
            contacts={contacts}
            edit={edit}
            mayManage={mayManage}
            loading={loadingPart.contacts}
            onAdded={() => {
              refreshContacts();
              refreshStats();
            }}
          />
        </TabsContent>

        <TabsContent value="activity">
          <PartnerActivityTab activity={activity} loading={loadingPart.activity} />
        </TabsContent>

        <TabsContent value="tasks" keep={edit.editing}>
          <TasksPanel
            title="Tasks"
            {...edit.parts()}
            scope={{ business_partner_id: partner.id }}
            emptyText="No tasks for this partner yet."
          />
        </TabsContent>

        <TabsContent value="documents">
          <DocumentsPanel
            {...edit.parts(mayManage)}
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

        <TabsContent value="notes" keep={edit.editing}>
          <NotesPanel
            {...edit.parts(mayManage)}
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
          <PartnerSnapshotTab revenue={revenueTrend} figures={detailStats ?? null} loading={loadingPart.revenue} />
        </TabsContent>

        <TabsContent value="whats-new" className="space-y-4">
          {mayManage && <PartnerNews agents={agents} />}
          <PartnerJobsTab jobs={partnerJobs} loading={loadingPart.jobs} />
        </TabsContent>
      </Tabs>
      <PageAgents agents={agents} tab={activeTab} />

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
