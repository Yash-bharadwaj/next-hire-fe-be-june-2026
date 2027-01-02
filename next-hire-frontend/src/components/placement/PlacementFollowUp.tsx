import { CalendarDays, ClipboardList, FileCheck, UserCheck } from "lucide-react";
import { Fact, FactGrid } from "@/components/shared/Facts";
import { IconCard } from "@/components/shared/IconCard";
import { EditableFields, EditableRows } from "@/components/shared/RecordEdit";
import { StarRating } from "@/components/shared/StarRating";
import { EmptyState } from "@/components/shared/States";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { RecordEdit } from "@/hooks/useRecordEdit";
import { formatDate, formatDay } from "@/lib/format";
import { DOCUMENT_LABELS, fromRows, ONBOARDING_LIST } from "@/lib/placementTypes";
import { getStatusLabel } from "@/lib/status";
import type { OnboardingDocument, Placement } from "@/services/placementService";

interface FollowUpProps {
  placement: Placement;
  edit: RecordEdit;
}

export const EvaluationCard = ({ placement, edit }: FollowUpProps) => (
  <IconCard
    icon={ClipboardList}
    title="Performance Evaluation"
    description="How the candidate is doing in this placement. Only recruiters see it."
  >
    <EditableFields edit={edit} names={["performance_rating", "performance_notes"]}>
      <FactGrid columns={2}>
        <Fact label="Rating">
          {placement.performance_rating != null && <StarRating value={placement.performance_rating} />}
        </Fact>
        <Fact label="Performance Notes">
          {placement.performance_notes && <span className="whitespace-pre-wrap">{placement.performance_notes}</span>}
        </Fact>
      </FactGrid>
    </EditableFields>
  </IconCard>
);

export const OnboardingCard = ({ placement, edit }: FollowUpProps) => (
  <IconCard icon={UserCheck} title="Onboarding Status">
    <EditableFields edit={edit} names={["onboarding_status"]}>
      <StatusBadge kind="onboarding" value={placement.onboarding_status} />
    </EditableFields>
    {placement.onboarding_completed_at && (
      <p className="text-muted-foreground">Completed on {formatDate(placement.onboarding_completed_at)}</p>
    )}
  </IconCard>
);

const DOCUMENT_COLORS: Record<OnboardingDocument["status"], "destructive" | "secondary" | "default" | "outline"> = {
  missing: "destructive",
  received: "secondary",
  approved: "default",
  not_needed: "outline",
};

/** The documents that this kind of employment asks for before the start. */
export const OnboardingDocumentsCard = ({ placement, edit }: FollowUpProps) => {
  const documents = placement.onboarding_documents ?? [];
  const shown = edit.editing
    ? fromRows<OnboardingDocument>(ONBOARDING_LIST, edit.rowsOf("onboarding_documents"))
    : documents;
  const needed = shown.filter(({ required, status }) => required && status !== "not_needed");
  const here = needed.filter(({ status }) => status !== "missing");
  return (
    <IconCard
      icon={FileCheck}
      title="Required Documents"
      description={
        needed.length > 0
          ? `${here.length} of ${needed.length} required documents received`
          : "What is needed before the first day"
      }
    >
      <EditableRows edit={edit} name="onboarding_documents">
        {documents.length === 0 ? (
          <EmptyState compact title="No documents asked for" />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Document</TableHead>
                <TableHead>Required</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {documents.map(({ name, required, status }) => (
                <TableRow key={name}>
                  <TableCell className="font-medium">{name}</TableCell>
                  <TableCell>{required ? "Yes" : "No"}</TableCell>
                  <TableCell>
                    <Badge variant={!required && status === "missing" ? "outline" : DOCUMENT_COLORS[status]}>
                      {DOCUMENT_LABELS[status]}
                    </Badge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </EditableRows>
    </IconCard>
  );
};

/** Whether a contract placement goes on after its end date. */
export const RenewalCard = ({ placement, edit }: FollowUpProps) => (
  <IconCard icon={CalendarDays} title="Renewal" description="Tracks whether this contract placement will be renewed.">
    <EditableFields edit={edit} names={["renewal_status", "renewal_date"]}>
      <FactGrid columns={2}>
        <Fact label="Renewal Status">
          {placement.renewal_status && getStatusLabel("renewal", placement.renewal_status)}
        </Fact>
        <Fact label="Renewal Date">{placement.renewal_date && formatDay(placement.renewal_date)}</Fact>
      </FactGrid>
    </EditableFields>
  </IconCard>
);
