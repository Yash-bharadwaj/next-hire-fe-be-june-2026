import { useState } from "react";
import { CalendarDays, ClipboardList, UserCheck } from "lucide-react";
import { DatePicker } from "@/components/shared/DatePicker";
import { Field } from "@/components/shared/Field";
import { IconCard } from "@/components/shared/IconCard";
import { OptionSelect } from "@/components/shared/OptionSelect";
import { StarRating } from "@/components/shared/StarRating";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { usePlacementManagement } from "@/hooks/usePlacements";
import { formatDate } from "@/lib/format";
import { statusOptions } from "@/lib/status";
import type { OnboardingStatus, Placement, RenewalStatus } from "@/services/placementService";

interface FollowUpProps {
  placement: Placement;
  onSaved: () => void;
}

const SaveButton = ({ busy, text, onClick }: { busy: boolean; text: string; onClick: () => void }) => (
  <div className="flex justify-end">
    <Button onClick={onClick} loading={busy}>
      {text}
    </Button>
  </div>
);

export const EvaluationCard = ({ placement, onSaved }: FollowUpProps) => {
  const [rating, setRating] = useState(placement.performance_rating ?? 0);
  const [notes, setNotes] = useState(placement.performance_notes ?? "");
  const { updatePlacement, loading } = usePlacementManagement();

  const handleSave = async () => {
    const saved = await updatePlacement(placement.id, {
      performance_rating: rating || null,
      performance_notes: notes.trim() || null,
    });
    if (saved) onSaved();
  };

  return (
    <IconCard
      icon={ClipboardList}
      title="Performance Evaluation"
      description="How the candidate is doing in this placement. Only recruiters see it."
    >
      <Field label="Rating">
        <StarRating value={rating} onChange={setRating} />
      </Field>
      <Field label="Performance Notes">
        <Textarea
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          placeholder="How is the candidate performing in this placement?"
          className="min-h-[140px]"
        />
      </Field>
      <SaveButton busy={loading} text="Save Evaluation" onClick={handleSave} />
    </IconCard>
  );
};

export const OnboardingCard = ({ placement, canEdit, onSaved }: FollowUpProps & { canEdit: boolean }) => {
  const { updateOnboardingStatus, loading } = usePlacementManagement();

  const handleChange = async (status: OnboardingStatus) => {
    if (await updateOnboardingStatus(placement.id, status)) onSaved();
  };

  return (
    <IconCard icon={UserCheck} title="Onboarding Status">
      <div className="flex items-center gap-3">
        {canEdit && (
          <div className="w-56">
            <OptionSelect
              aria-label="Onboarding Status"
              value={placement.onboarding_status}
              onChange={handleChange}
              disabled={loading}
              options={statusOptions("onboarding")}
            />
          </div>
        )}
        <StatusBadge kind="onboarding" value={placement.onboarding_status} />
      </div>
      {placement.onboarding_completed_at && (
        <p className="text-muted-foreground">Completed on {formatDate(placement.onboarding_completed_at)}</p>
      )}
    </IconCard>
  );
};

/** Whether a contract placement goes on after its end date. */
export const RenewalCard = ({ placement, onSaved }: FollowUpProps) => {
  const [status, setStatus] = useState<RenewalStatus | "">(placement.renewal_status ?? "");
  const [date, setDate] = useState(placement.renewal_date?.slice(0, 10) ?? "");
  const { updatePlacement, loading } = usePlacementManagement();

  const handleSave = async () => {
    const saved = await updatePlacement(placement.id, { renewal_status: status || null, renewal_date: date || null });
    if (saved) onSaved();
  };

  return (
    <IconCard icon={CalendarDays} title="Renewal" description="Tracks whether this contract placement will be renewed.">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Renewal Status">
          <OptionSelect value={status} onChange={setStatus} placeholder="Not set" options={statusOptions("renewal")} />
        </Field>
        <Field label="Renewal Date">
          <DatePicker value={date} onChange={setDate} />
        </Field>
      </div>
      <SaveButton busy={loading} text="Save Renewal Details" onClick={handleSave} />
    </IconCard>
  );
};
