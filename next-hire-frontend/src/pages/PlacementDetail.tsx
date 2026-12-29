import { useGoBack } from "@/hooks/useGoBack";
import { useState } from "react";
import { useParams } from "react-router-dom";
import { Pencil } from "lucide-react";
import { DocumentsPanel } from "@/components/DocumentsPanel";
import { JobProfitabilityPanel } from "@/components/JobProfitabilityPanel";
import { NotesPanel } from "@/components/NotesPanel";
import { DetailSkeleton } from "@/components/Skeletons";
import { TasksPanel } from "@/components/TasksPanel";
import { EditPlacementDialog } from "@/components/placement/PlacementDialogs";
import { EvaluationCard, OnboardingCard, RenewalCard } from "@/components/placement/PlacementFollowUp";
import { PlacementOverviewTab } from "@/components/placement/PlacementOverviewTab";
import { formatMoney, getCandidateName } from "@/components/placement/placementReports";
import { PlacementSubmissionCard } from "@/components/placement/PlacementSubmissionCard";
import { DetailHeader } from "@/components/shared/DetailHeader";
import { RefreshButton } from "@/components/shared/RefreshButton";
import { RecordError } from "@/components/shared/States";
import { ScoreBadge, StatusBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import { AgentsOfRecord } from "@/components/automation/reports/RecordAgentsCard";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { isAllowed } from "@/lib/access";
import { useJobProfitability } from "@/hooks/useJobProfitability";
import { usePlacementDetail } from "@/hooks/usePlacements";
import { getStatusLabel } from "@/lib/status";
import { placementService, type Placement } from "@/services/placementService";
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

const PlacementDetail = () => {
  const { id } = useParams();
  const goBack = useGoBack("/dashboard/placements");
  const { placement, loading, refreshing, error, errorStatus, refresh } = usePlacementDetail(id);
  const canManage = isAllowed(placement, "placement.manage");
  // Being the recruiter on the placement doesn't yet put them on its job.
  const canSeeJobFigures = isAllowed(placement?.job, "job.viewFigures");
  const profitability = useJobProfitability(canSeeJobFigures ? placement?.job_id : undefined);
  const { seesPay } = useAccess();
  const [editing, setEditing] = useState(false);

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
        onBack={() => void profitability.leave(goBack)}
        badges={
          <>
            <StatusBadge kind="placement" value={placement.status} />
            {placement.submission?.ai_score != null && (
              <ScoreBadge score={placement.submission.ai_score}>AI match </ScoreBadge>
            )}
          </>
        }
        actions={
          <>
            <RefreshButton onClick={refresh} loading={refreshing} />
            {canManage && (
              <Button onClick={() => setEditing(true)}>
                <Pencil />
                Edit Placement
              </Button>
            )}
          </>
        }
        figures={getFigures(placement, canManage, seesPay)}
      />

      <Tabs defaultValue="overview">
        <TabsList>
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="submission">Submission</TabsTrigger>
          <TabsTrigger value="notes">{canManage ? "Notes & Tasks" : "Notes"}</TabsTrigger>
          {canManage && <TabsTrigger value="evaluation">Evaluation</TabsTrigger>}
          <TabsTrigger value="documents">Documents</TabsTrigger>
          {canSeeJobFigures && <TabsTrigger value="profitability">Profitability</TabsTrigger>}
          <TabsTrigger value="onboarding">Onboarding</TabsTrigger>
        </TabsList>

        <TabsContent value="overview">
          <PlacementOverviewTab placement={placement} />
          <AgentsOfRecord module="placement" recordId={placement.id} className="mt-6" />
        </TabsContent>
        <TabsContent value="submission">
          <PlacementSubmissionCard submission={placement.submission} />
        </TabsContent>
        <TabsContent value="notes" className="space-y-6">
          <NotesPanel
            otherReaders="The candidate and their vendor"
            title="Placement Notes"
            description="Structured notes and feedback about this placement"
            notes={placement.notes_history || []}
            canEdit={canManage}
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
              scope={{ submission_id: placement.submission_id }}
              emptyText="No tasks for this placement yet."
            />
          )}
        </TabsContent>
        <TabsContent value="documents">
          <DocumentsPanel
            title="Placement Documents"
            documents={placement.attachments || []}
            canEdit={canManage}
            onUpload={async (data) => {
              await placementService.addPlacementAttachment(placement.id, data);
              refresh();
            }}
          />
        </TabsContent>
        <TabsContent value="onboarding" className="space-y-4">
          <OnboardingCard placement={placement} canEdit={canManage} onSaved={refresh} />
          {canManage && placement.placement_type !== "permanent" && (
            <RenewalCard placement={placement} onSaved={refresh} />
          )}
        </TabsContent>
        {canManage && (
          <>
            <TabsContent value="evaluation">
              <EvaluationCard placement={placement} onSaved={refresh} />
            </TabsContent>
            {canSeeJobFigures && (
              <TabsContent value="profitability">
                <JobProfitabilityPanel state={profitability} job={placement.job} />
              </TabsContent>
            )}
          </>
        )}
      </Tabs>

      {editing && (
        <EditPlacementDialog
          placement={placement}
          onClose={() => setEditing(false)}
          onDone={() => {
            setEditing(false);
            refresh();
          }}
        />
      )}
    </div>
  );
};

export default PlacementDetail;
