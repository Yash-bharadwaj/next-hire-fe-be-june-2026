import { useState } from "react";
import { DatePicker } from "@/components/shared/DatePicker";
import { Field } from "@/components/shared/Field";
import { FormDialog, ReassignDialog } from "@/components/shared/FormDialog";
import { OptionSelect, TeamMemberSelect } from "@/components/shared/OptionSelect";
import { StarRating } from "@/components/shared/StarRating";
import { Combobox } from "@/components/ui/combobox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useInterviewDetail, useInterviewManagement } from "@/hooks/useInterviews";
import { MAX_PAGE_SIZE } from "@/lib/constants";
import { FINISHED_STATUSES } from "@/lib/status";
import { formatDate, formatDuration, formatFullName, toDayValue, toMoment, toTimeValue } from "@/lib/format";
import type { Interview, InterviewStatus, InterviewType } from "@/services/interviewService";
import { submissionService } from "@/services/submissionService";
import { BusyTimes } from "./BusyTimes";
import { DEFAULT_MINUTES, getCandidateName, STATUS_OPTIONS, TYPE_OPTIONS } from "./interviewView";

const LENGTHS = [15, 30, 45, 60, 90, 120];

const toForm = (interview?: Interview) => {
  const start = interview && new Date(interview.scheduled_at);
  return {
    interview_type: interview?.interview_type ?? ("video" as InterviewType),
    date: start ? toDayValue(start) : "",
    time: start ? toTimeValue(start) : "",
    minutes: interview?.duration_minutes || DEFAULT_MINUTES,
    location: interview?.location ?? "",
    meeting_link: interview?.meeting_link ?? "",
    interviewer_id: interview?.interviewer_id ?? "",
    notes: interview?.notes ?? "",
  };
};

type InterviewForm = ReturnType<typeof toForm>;

const isComplete = ({ date, time, interview_type, location }: InterviewForm) =>
  Boolean(date && time && (interview_type !== "in_person" || location.trim()));

/** The form as the server wants it: empty values as null, and only the place that fits the type. */
const toRequest = ({ date, time, minutes, location, meeting_link, ...form }: InterviewForm) => {
  const isInPerson = form.interview_type === "in_person";
  return {
    interview_type: form.interview_type,
    scheduled_at: toMoment(date, time).toISOString(),
    duration_minutes: minutes,
    location: isInPerson ? location.trim() : null,
    meeting_link: isInPerson || form.interview_type === "phone" ? null : meeting_link.trim() || null,
    interviewer_id: form.interviewer_id || null,
    notes: form.notes.trim() || null,
  };
};

interface InterviewFieldsProps {
  form: InterviewForm;
  onChange: (changes: Partial<InterviewForm>) => void;
  isNew?: boolean;
  /** Empty until one is chosen. */
  submissionId: string;
  /** The interview as it is saved, when it is being changed. */
  saved?: Interview;
}

/** When a saved interview takes place, as a calendar tells it. */
const spanOf = ({ scheduled_at, duration_minutes }: Interview) => ({
  start: scheduled_at,
  end: new Date(new Date(scheduled_at).getTime() + duration_minutes * 60_000).toISOString(),
});

const InterviewFields = ({ form, onChange, isNew, submissionId, saved }: InterviewFieldsProps) => {
  const lengths = [...new Set([...LENGTHS, form.minutes])].sort((a, b) => a - b);
  return (
    <>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Interview Type">
          <OptionSelect
            value={form.interview_type}
            onChange={(interview_type) => onChange({ interview_type })}
            options={TYPE_OPTIONS}
          />
        </Field>
        <Field label="Duration">
          <OptionSelect
            value={String(form.minutes)}
            onChange={(minutes) => onChange({ minutes: Number(minutes) })}
            options={lengths.map((minutes) => ({ value: String(minutes), label: formatDuration(minutes) }))}
          />
        </Field>
        <Field label="Date" required>
          <DatePicker
            value={form.date}
            min={isNew ? toDayValue(new Date()) : undefined}
            onChange={(date) => onChange({ date })}
            required
          />
        </Field>
        <Field label="Time" required>
          <Input type="time" value={form.time} onChange={(event) => onChange({ time: event.target.value })} required />
        </Field>
      </div>
      {form.date && submissionId && (
        <BusyTimes
          submissionId={submissionId}
          interviewerId={form.interviewer_id}
          date={form.date}
          time={form.time}
          minutes={form.minutes}
          except={saved && spanOf(saved)}
        />
      )}
      {form.interview_type === "in_person" ? (
        <Field label="Location" required>
          <Input
            value={form.location}
            onChange={(event) => onChange({ location: event.target.value })}
            placeholder="Office address or meeting room"
            required
          />
        </Field>
      ) : (
        form.interview_type !== "phone" && (
          <Field
            label="Meeting Link"
            hint={
              isNew && form.interview_type === "video" ? "Leave blank to auto-generate and email the link." : undefined
            }
          >
            <Input
              type="url"
              value={form.meeting_link}
              onChange={(event) => onChange({ meeting_link: event.target.value })}
              placeholder="https://zoom.us/j/... or https://meet.google.com/..."
            />
          </Field>
        )
      )}
      <Field label="Interviewer">
        <TeamMemberSelect
          value={form.interviewer_id}
          onChange={(interviewer_id) => onChange({ interviewer_id })}
          placeholder={isNew ? "You" : "Select interviewer"}
        />
      </Field>
      <Field label="Notes">
        <Textarea
          value={form.notes}
          onChange={(event) => onChange({ notes: event.target.value })}
          placeholder="For your team, such as topics to ask about. The candidate doesn't see this."
          rows={3}
        />
      </Field>
      <p className="text-xs text-muted-foreground">
        The candidate receives an email with a calendar invitation, and an update when the time or place changes.
      </p>
    </>
  );
};

/** Chooses one of the submissions that are still open. */
const SubmissionField = ({ value, onChange }: { value: string; onChange: (id: string) => void }) => {
  const { data, loading } = useApiQuery({
    key: ["submissions", "open-options"],
    load: async () => (await submissionService.getSubmissions({ limit: MAX_PAGE_SIZE })).data.submissions,
    failureMessage: "Couldn't load the candidates",
  });
  const open = (data ?? []).filter(({ status }) => !FINISHED_STATUSES.includes(status));
  return (
    <Field label="Candidate and Job" required>
      <Combobox
        value={value}
        onChange={onChange}
        disabled={open.length === 0}
        placeholder={
          loading ? "Loading candidates..." : open.length ? "Select a candidate..." : "Nobody is in progress"
        }
        searchPlaceholder="Search by candidate, job or company..."
        options={open.map(({ id, candidate, job }) => ({
          value: id,
          label: [formatFullName(candidate), job?.title, job?.company_name].filter(Boolean).join(" · "),
        }))}
      />
    </Field>
  );
};

interface ScheduleInterviewDialogProps {
  /** Without one, the dialog asks for it. */
  submission?: {
    id: string;
    candidate?: { first_name: string; last_name: string };
    job?: { title?: string; company_name?: string };
  };
  onClose: () => void;
  onDone: () => void;
}

export const ScheduleInterviewDialog = ({ submission, onClose, onDone }: ScheduleInterviewDialogProps) => {
  const { candidate, job } = submission ?? {};
  const [id, setId] = useState(submission?.id ?? "");
  const [form, setForm] = useState(() => toForm());
  const { createInterview, loading } = useInterviewManagement();

  const handleSave = async () => {
    const { location, meeting_link, interviewer_id, notes, ...details } = toRequest(form);
    const created = await createInterview({
      ...details,
      submission_id: id,
      location: location ?? undefined,
      meeting_link: meeting_link ?? undefined,
      interviewer_id: interviewer_id ?? undefined,
      notes: notes ?? undefined,
    });
    if (created) onDone();
  };

  return (
    <FormDialog
      size="lg"
      title="Schedule Interview"
      description={
        submission
          ? `${formatFullName(candidate)} for ${job?.title} at ${job?.company_name}`
          : "Choose who to interview, and when"
      }
      confirmText="Schedule Interview"
      disabled={!id || !isComplete(form)}
      busy={loading}
      onConfirm={handleSave}
      onClose={onClose}
    >
      {!submission && <SubmissionField value={id} onChange={setId} />}
      <InterviewFields isNew submissionId={id} form={form} onChange={(changes) => setForm({ ...form, ...changes })} />
    </FormDialog>
  );
};

interface InterviewDialogProps {
  interview: Interview;
  onClose: () => void;
  onDone: () => void;
}

const EditForm = ({ interview, onClose, onDone }: InterviewDialogProps) => {
  const [form, setForm] = useState(() => toForm(interview));
  const [status, setStatus] = useState(interview.status);
  const [rating, setRating] = useState(interview.rating ?? 0);
  const [feedback, setFeedback] = useState(interview.feedback ?? "");
  const { updateInterview, loading } = useInterviewManagement();

  const handleSave = async () => {
    const saved = await updateInterview(interview.id, {
      ...toRequest(form),
      status,
      rating: rating || null,
      feedback: feedback.trim() || null,
    });
    if (saved) onDone();
  };

  return (
    <FormDialog
      size="lg"
      title="Edit Interview"
      description={`${getCandidateName(interview)} for ${interview.submission?.job?.title}`}
      confirmText="Save Changes"
      disabled={!isComplete(form)}
      busy={loading}
      onConfirm={handleSave}
      onClose={onClose}
    >
      <InterviewFields
        submissionId={interview.submission_id}
        saved={interview}
        form={form}
        onChange={(changes) => setForm({ ...form, ...changes })}
      />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Status">
          <OptionSelect value={status} onChange={setStatus} options={STATUS_OPTIONS} />
        </Field>
        <Field label="Rating">
          <StarRating value={rating} onChange={setRating} />
        </Field>
      </div>
      <Field label="Feedback">
        <Textarea value={feedback} onChange={(event) => setFeedback(event.target.value)} rows={3} />
      </Field>
    </FormDialog>
  );
};

/** Changes an interview. Loads it first, because lists hold only the start of long texts. */
export const EditInterviewDialog = ({ interview, ...dialog }: InterviewDialogProps) => {
  const { interview: complete } = useInterviewDetail(interview.id);
  return complete && <EditForm interview={complete} {...dialog} />;
};

export const ChangeInterviewerDialog = ({ interview, onClose, onDone }: InterviewDialogProps) => {
  const { updateInterview, loading } = useInterviewManagement();
  return (
    <ReassignDialog
      description="Reassign the interviewer for this interview."
      currentId={interview.interviewer_id}
      busy={loading}
      onReassign={async (interviewer_id) => {
        if (await updateInterview(interview.id, { interviewer_id })) onDone();
      }}
      onClose={onClose}
    />
  );
};

interface UpdateInterviewStatusDialogProps {
  interviews: Interview[];
  onClose: () => void;
  onDone: () => void;
}

/** Changes the status of one of the interviews in a list. */
export const UpdateInterviewStatusDialog = ({ interviews, onClose, onDone }: UpdateInterviewStatusDialogProps) => {
  const [interviewId, setInterviewId] = useState("");
  const [status, setStatus] = useState<InterviewStatus | "">("");
  const { updateInterview, loading } = useInterviewManagement();

  const handleSave = async () => {
    if (status && (await updateInterview(interviewId, { status }))) onDone();
  };

  return (
    <FormDialog
      title="Update Interview Status"
      description="Choose an interview from the current list and its new status."
      confirmText="Update Status"
      disabled={!interviewId || !status}
      busy={loading}
      onConfirm={handleSave}
      onClose={onClose}
    >
      <Field label="Interview">
        <OptionSelect
          value={interviewId}
          onChange={setInterviewId}
          placeholder="Select an interview"
          options={interviews.map((interview) => ({
            value: interview.id,
            label: [
              getCandidateName(interview),
              interview.submission?.job?.title,
              formatDate(interview.scheduled_at),
            ].join(" · "),
          }))}
        />
      </Field>
      <Field label="New Status">
        <OptionSelect value={status} onChange={setStatus} placeholder="Select a status" options={STATUS_OPTIONS} />
      </Field>
    </FormDialog>
  );
};
