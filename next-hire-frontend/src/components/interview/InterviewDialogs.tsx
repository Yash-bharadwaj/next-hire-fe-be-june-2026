import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Field } from "@/components/shared/Field";
import { FormDialog, ReassignDialog } from "@/components/shared/FormDialog";
import { OptionSelect } from "@/components/shared/OptionSelect";
import { ValueFields } from "@/components/shared/ValueFields";
import { Combobox } from "@/components/ui/combobox";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useInterviewManagement } from "@/hooks/useInterviews";
import { useTeamMembers } from "@/hooks/useTeamMembers";
import { MAX_PAGE_SIZE } from "@/lib/constants";
import { formatDate, formatFullName, formatPersonName } from "@/lib/format";
import { allInterviewFields, scheduleFields, toScheduleRequest } from "@/lib/interviewFields";
import { FINISHED_STATUSES } from "@/lib/status";
import { findProblem, toFormValues, withoutEmpty, type FormValues } from "@/lib/valueForm";
import type { CreateInterviewRequest, Interview, InterviewStatus } from "@/services/interviewService";
import type { TeamMember } from "@/services/recruiterService";
import { submissionService } from "@/services/submissionService";
import { BusyTimes } from "./BusyTimes";
import { getCandidateName, STATUS_OPTIONS } from "./interviewView";

const toOptions = (members: TeamMember[]) =>
  members.map((member) => ({ value: member.id, label: formatPersonName(member) || member.email }));

/** Everyone on the team, to choose an interviewer from. */
export const useInterviewers = () => {
  const members = useTeamMembers();
  return useMemo(() => toOptions(members), [members]);
};

/** What is taken on the chosen day, once there is one. */
export const ChosenTime = ({ submissionId, values }: { submissionId: string; values: FormValues }) =>
  values.date && submissionId && values.held_by !== "guest" ? (
    <BusyTimes
      submissionId={submissionId}
      interviewerId={String(values.interviewer_id ?? "")}
      date={String(values.date)}
      time={String(values.time)}
      minutes={Number(values.duration_minutes)}
    />
  ) : null;

export const WhoIsTold = () => (
  <p className="text-xs text-muted-foreground">
    The candidate and the interviewer receive an email with a calendar invitation, and an update when the time or place
    changes.
  </p>
);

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
  const team = useInterviewers();
  const [values, setValues] = useState(() => toFormValues(allInterviewFields([])));
  const fields = scheduleFields(values, { team, isNew: true });
  const { createInterview, loading } = useInterviewManagement();

  const handleSave = async () => {
    const problem = findProblem(fields, values);
    if (problem) {
      toast.error(problem);
      return;
    }
    const given = withoutEmpty(toScheduleRequest(values)) as Omit<CreateInterviewRequest, "submission_id">;
    const created = await createInterview({ ...given, submission_id: id });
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
      disabled={!id || !values.date || !values.time}
      busy={loading}
      onConfirm={handleSave}
      onClose={onClose}
    >
      {!submission && <SubmissionField value={id} onChange={setId} />}
      <ValueFields
        fields={fields}
        values={values}
        onChange={(changes) => setValues((known) => ({ ...known, ...changes }))}
      />
      <ChosenTime submissionId={id} values={values} />
      <WhoIsTold />
    </FormDialog>
  );
};

interface InterviewDialogProps {
  interview: Interview;
  onClose: () => void;
  onDone: () => void;
}

export const ChangeInterviewerDialog = ({ interview, onClose, onDone }: InterviewDialogProps) => {
  const { updateInterview, loading } = useInterviewManagement();
  return (
    <ReassignDialog
      description="Reassign the interviewer for this interview."
      currentId={interview.interviewer_id}
      busy={loading}
      onReassign={async (interviewer_id) => {
        // Whoever it was before, a colleague holds it now.
        if (await updateInterview(interview.id, { interviewer_id, interviewer_email: null })) onDone();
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
