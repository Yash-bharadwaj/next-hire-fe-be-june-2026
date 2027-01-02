import { useGoBack } from "@/hooks/useGoBack";
import { useState } from "react";
import { useParams } from "react-router-dom";
import { DocumentsPanel } from "@/components/DocumentsPanel";
import { JobProfitabilityPanel } from "@/components/JobProfitabilityPanel";
import { NotesPanel } from "@/components/NotesPanel";
import { DetailSkeleton } from "@/components/Skeletons";
import { TasksPanel } from "@/components/TasksPanel";
import { PlacementCompensationTab } from "@/components/placement/PlacementCompensationTab";
import {
  EvaluationCard,
  OnboardingCard,
  OnboardingDocumentsCard,
  RenewalCard,
} from "@/components/placement/PlacementFollowUp";
import { PlacementOverviewTab } from "@/components/placement/PlacementOverviewTab";
import { formatMoney, getCandidateName } from "@/components/placement/placementReports";
import { PlacementSubmissionCard } from "@/components/placement/PlacementSubmissionCard";
import { DetailHeader } from "@/components/shared/DetailHeader";
import { RefreshButton } from "@/components/shared/RefreshButton";
import { RecordError } from "@/components/shared/States";
import { ScoreBadge, StatusBadge } from "@/components/shared/StatusBadge";
import { EditButtons, EditBar } from "@/components/shared/RecordEdit";
import { PageAgents } from "@/components/automation/reports/PageAgents";
import { RecordAgentsCard } from "@/components/automation/reports/RecordAgentsCard";
import { useRecordAgents } from "@/components/automation/reports/useRecordAgents";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { isAllowed } from "@/lib/access";
import { useJobProfitability } from "@/hooks/useJobProfitability";
import { usePlacementDetail, usePlacementManagement, usePlacementTypes } from "@/hooks/usePlacements";
import { useRecordEdit } from "@/hooks/useRecordEdit";
import { ALL_PLACEMENT_FIELDS, changeTerms, placementFields } from "@/lib/placementFields";
import { COMPENSATION_LIST, ONBOARDING_LIST, switchRows } from "@/lib/placementTypes";
import { getStatusLabel } from "@/lib/status";
import { placementService, type Placement, type UpdatePlacementRequest } from "@/services/placementService";
import { useAccess } from "@/hooks/useAccess";

/** The numbers under the title. What the agency earns is for recruiters only. */
const getFigures = (placement: Placement, canManage: boolean, seesPay: boolean) => {
  const money = (amount?: number | null, unit = "") =>
    Number(amount) ? `${formatMoney(amount, placement.salary_currency)}${unit}` : "—";
  const figures = seesPay ? [{ label: "Salary / Gross Value", value: money(placement.salary) }] : [];
  if (canManage) {
    const { commission_percentage, performance_rating } = placement;
    figures.push(
      { label: "Commission", value: money(placement.commission_amount) },
      { label: "Commission %", value: commission_percentage != null ? `${commission_percentage}%` : "—" },
      { label: "Performance", value: performance_rating != null ? `${performance_rating} / 5` : "—" },
    );
    if (placement.placement_type !== "permanent") {
      const rate = placement.billing_rate ?? placement.job?.bill_rate_min;
      figures.push({ label: "Billing Rate", value: money(rate, "/hr") });
    }
  }
  return [...figures, { label: "Onboarding", value: getStatusLabel("onboarding", placement.onboarding_status) }];
};

const LISTS = { compensation: COMPENSATION_LIST, onboarding_documents: ONBOARDING_LIST };

const PlacementDetail = () => {
  const { id } = useParams();
  const goBack = useGoBack("/dashboard/placements");
  const { placement, loading, refreshing, error, errorStatus, refresh } = usePlacementDetail(id);
  const canManage = isAllowed(placement, "placement.manage");
  // Being the recruiter on the placement doesn't yet put them on its job.
  const canSeeJobFigures = isAllowed(placement?.job, "job.viewFigures");
  const profitability = useJobProfitability(canSeeJobFigures ? placement?.job_id : undefined);
  const [tab, setTab] = useState("overview");
  const agents = useRecordAgents("placement", placement?.id);
  const { seesPay } = useAccess();
  const { updatePlacement } = usePlacementManagement();
  const types = usePlacementTypes(canManage).data ?? undefined;
  const fields = useRecordEdit({
    record: placement ?? undefined,
    fieldsOf: (values) => placementFields(values, seesPay, types),
    allFields: ALL_PLACEMENT_FIELDS,
    lists: LISTS,
    mayEdit: canManage,
    follow: (values, changes) => changeTerms(values, changes, types),
    alsoChanged: profitability.isDirty,
    onCancel: () => void profitability.refetch(),
    onSave: async (changes) => {
      if (profitability.isDirty && !(await profitability.handleSave())) return false;
      if (Object.keys(changes).length === 0) return true;
      if (!(await updatePlacement(placement!.id, changes as UpdatePlacementRequest))) return false;
      await refresh();
      return true;
    },
  });
  /** Another employment type brings its own components and documents. */
  const edit: typeof fields = {
    ...fields,
    change: (changes) => {
      fields.change(changes);
      const type = types?.find(({ name }) => name === changes.employment_type);
      if (!type) return;
      if (seesPay)
        fields.changeRows(
          "compensation",
          switchRows(COMPENSATION_LIST, type.compensation, fields.rowsOf("compensation")),
        );
      fields.changeRows(
        "onboarding_documents",
        switchRows(ONBOARDING_LIST, type.documents, fields.rowsOf("onboarding_documents")),
      );
    },
  };

  if (loading) return <DetailSkeleton label="Loading placement" />;
  if (error || !placement) {
    return <RecordError what="placement" error={error} errorStatus={errorStatus} onRetry={refresh} />;
  }

  return (
    <div className="space-y-4">
      <DetailHeader
        recordId={placement.placement_id}
        title={placement.job?.title || "Placement"}
        description={[getCandidateName(placement), placement.job?.company_name].filter(Boolean).join(" • ")}
        onBack={() => void edit.leave(goBack)}
        badges={
          <>
            <StatusBadge kind="placement" value={placement.status} />
            {placement.submission?.ai_score != null && (
              <ScoreBadge score={placement.submission.ai_score}>AI match </ScoreBadge>
            )}
          </>
        }
        actions={
          <EditButtons label="Edit Placement" mayEdit={canManage} edit={edit}>
            <RefreshButton onClick={refresh} loading={refreshing} />
          </EditButtons>
        }
        figures={getFigures(placement, canManage, seesPay)}
      />

      <EditBar edit={edit} parts="Notes, tasks and documents" />

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="overview">Overview</TabsTrigger>
          {seesPay && <TabsTrigger value="compensation">Compensation</TabsTrigger>}
          <TabsTrigger value="submission">Submission</TabsTrigger>
          <TabsTrigger value="notes">{canManage ? "Notes & Tasks" : "Notes"}</TabsTrigger>
          {canManage && <TabsTrigger value="evaluation">Evaluation</TabsTrigger>}
          <TabsTrigger value="documents">Documents</TabsTrigger>
          {canSeeJobFigures && <TabsTrigger value="profitability">Profitability</TabsTrigger>}
          <TabsTrigger value="onboarding">Onboarding</TabsTrigger>
        </TabsList>

        <TabsContent value="overview">
          <PlacementOverviewTab placement={placement} edit={edit} />
          <RecordAgentsCard agents={agents} className="mt-6" />
        </TabsContent>
        {seesPay && (
          <TabsContent value="compensation">
            <PlacementCompensationTab placement={placement} edit={edit} />
          </TabsContent>
        )}
        <TabsContent value="submission">
          <PlacementSubmissionCard submission={placement.submission} />
        </TabsContent>
        <TabsContent value="notes" keep={edit.editing} className="space-y-6">
          <NotesPanel
            otherReaders="The candidate and their vendor"
            title="Placement Notes"
            description="Structured notes and feedback about this placement"
            notes={placement.notes_history || []}
            {...edit.parts(canManage)}
            onAdd={async (data) => {
              await placementService.addPlacementNote(placement.id, data);
              refresh();
            }}
            onUpdate={async (noteId, data) => {
              await placementService.updatePlacementNote(placement.id, noteId, data);
              refresh();
            }}
            onDelete={async (noteId) => {
              await placementService.deletePlacementNote(placement.id, noteId);
              refresh();
            }}
          />
          {canManage && (
            <TasksPanel
              title="Tasks"
              {...edit.parts()}
              scope={{ submission_id: placement.submission_id }}
              emptyText="No tasks for this placement yet."
            />
          )}
        </TabsContent>
        <TabsContent value="documents">
          <DocumentsPanel
            title="Placement Documents"
            documents={placement.attachments || []}
            {...edit.parts(canManage)}
            onUpload={async (data) => {
              await placementService.addPlacementAttachment(placement.id, data);
              refresh();
            }}
          />
        </TabsContent>
        <TabsContent value="onboarding" className="space-y-4">
          <OnboardingCard placement={placement} edit={edit} />
          <OnboardingDocumentsCard placement={placement} edit={edit} />
          {canManage && placement.placement_type !== "permanent" && <RenewalCard placement={placement} edit={edit} />}
        </TabsContent>
        {canManage && (
          <>
            <TabsContent value="evaluation">
              <EvaluationCard placement={placement} edit={edit} />
            </TabsContent>
            {canSeeJobFigures && (
              <TabsContent value="profitability">
                <JobProfitabilityPanel
                  state={profitability}
                  job={placement.job}
                  canEdit={edit.editing && isAllowed(placement.job, "job.manage")}
                />
              </TabsContent>
            )}
          </>
        )}
      </Tabs>
      <PageAgents agents={agents} tab={tab} />
    </div>
  );
};

export default PlacementDetail;
