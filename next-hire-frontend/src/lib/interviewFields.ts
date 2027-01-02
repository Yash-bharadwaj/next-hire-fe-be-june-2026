import type { RecordList } from "@/hooks/useRecordEdit";
import { formatDuration, toDayValue, toMoment, toTimeValue } from "@/lib/format";
import { statusOptions } from "@/lib/status";
import type { FormField, FormValues } from "@/lib/valueForm";
import type { Interview, InterviewType, UpdateInterviewRequest } from "@/services/interviewService";

const LENGTHS = [15, 30, 45, 60, 90, 120];
const USUAL_LENGTH = "60";

/** Who holds an interview: a colleague, or someone without an account, such as a manager of the client. */
const TEAM = "team";
const GUEST = "guest";

export type Option = { value: string; label: string };

/** An interview with its day, its time and its interviewer in fields of their own. */
export const toInterviewForm = (interview?: Interview) => {
  const start = interview && new Date(interview.scheduled_at);
  return {
    ...interview,
    date: start && toDayValue(start),
    time: start && toTimeValue(start),
    held_by: interview?.interviewer_email ? GUEST : TEAM,
    questions: interview?.questions?.map((question, index) => ({ ...question, id: `question-${index}` })),
  };
};

/** When, where and with whom. What is asked depends on the type and on who holds it. */
export const scheduleFields = (
  values: FormValues,
  { team, isNew }: { team: Option[]; isNew?: boolean },
): FormField[] => {
  const type = values.interview_type || "video";
  const lengths = [...new Set([...LENGTHS, Number(values.duration_minutes || USUAL_LENGTH)])].sort((a, b) => a - b);
  return [
    {
      name: "interview_type",
      label: "Interview Type",
      type: "select",
      usual: "video",
      required: true,
      options: statusOptions("interviewType"),
    },
    {
      name: "duration_minutes",
      label: "Duration",
      type: "select",
      usual: USUAL_LENGTH,
      required: true,
      options: lengths.map((minutes) => ({ value: String(minutes), label: formatDuration(minutes) })),
    },
    { name: "date", label: "Date", type: "date", required: true, min: isNew ? toDayValue(new Date()) : undefined },
    { name: "time", label: "Time", type: "time", required: true },
    ...(type === "in_person"
      ? [{ name: "location", label: "Location", required: true, placeholder: "Office address or meeting room" }]
      : type === "phone"
        ? []
        : [
            {
              name: "meeting_link",
              label: "Meeting Link",
              type: "url" as const,
              placeholder: "https://meet.google.com/...",
              hint: isNew ? "Leave it blank to get a link by itself." : undefined,
            },
          ]),
    {
      name: "held_by",
      label: "Interviewer Is",
      type: "select",
      usual: TEAM,
      options: [
        { value: TEAM, label: "On the team" },
        { value: GUEST, label: "Outside the team, by email" },
      ],
    },
    ...(values.held_by === GUEST
      ? [
          {
            name: "interviewer_email",
            label: "Interviewer's Email",
            type: "email" as const,
            required: true,
            placeholder: "name@company.com",
            hint: "No account is needed. They get the invitation by email.",
          },
          { name: "interviewer_name", label: "Interviewer's Name", placeholder: "Optional" },
        ]
      : [
          {
            name: "interviewer_id",
            label: "Interviewer",
            type: "search" as const,
            placeholder: isNew ? "You" : undefined,
            options: team,
          },
        ]),
    {
      name: "notes",
      label: "Notes",
      type: "multiline",
      placeholder: "For your team, such as topics to ask about. The candidate doesn't see this.",
    },
  ];
};

/** How it went. */
const RESULT_FIELDS: FormField[] = [
  { name: "status", label: "Status", type: "select", required: true, options: statusOptions("interview") },
  { name: "rating", label: "Rating", type: "rating" },
  { name: "feedback", label: "Feedback", type: "multiline", placeholder: "What the interviewer thinks" },
  {
    name: "summary",
    label: "Interview Summary",
    type: "multiline",
    rows: 8,
    placeholder: "What came out of the interview, for your colleagues and the client",
  },
];

export const interviewFields = (values: FormValues, team: Option[]): FormField[] => [
  ...scheduleFields(values, { team }),
  ...RESULT_FIELDS,
];

/** With every field that a choice can bring up. */
export const allInterviewFields = (team: Option[]): FormField[] => {
  const ways: FormValues[] = [
    { interview_type: "in_person", held_by: TEAM },
    { interview_type: "video", held_by: GUEST },
  ];
  const fields = ways.flatMap((values) => interviewFields(values, team));
  return [...new Map(fields.map((field) => [field.name, field])).values()];
};

export const SCHEDULE_NAMES = [
  "interview_type",
  "duration_minutes",
  "date",
  "time",
  "location",
  "meeting_link",
  "held_by",
  "interviewer_id",
  "interviewer_email",
  "interviewer_name",
  "notes",
];

export const QUESTION_LIST: RecordList = {
  noun: "question",
  fields: [
    { name: "question", label: "Question", type: "multiline", rows: 2, required: true },
    { name: "answer", label: "Answer", type: "multiline", rows: 3, placeholder: "What the candidate said" },
    { name: "rating", label: "Rating of the Answer", type: "rating" },
  ],
};

const textOf = (value: FormValues[string] | undefined) => String(value ?? "").trim() || null;

/** When, where and with whom, as the server wants it: only the place that fits the type, and one interviewer. */
export const toScheduleRequest = (values: FormValues) => {
  const interview_type = String(values.interview_type) as InterviewType;
  const isInPerson = interview_type === "in_person";
  const isGuest = values.held_by === GUEST;
  return {
    interview_type,
    scheduled_at: toMoment(String(values.date), String(values.time)).toISOString(),
    duration_minutes: Number(values.duration_minutes),
    location: isInPerson ? textOf(values.location) : null,
    meeting_link: isInPerson || interview_type === "phone" ? null : textOf(values.meeting_link),
    interviewer_id: textOf(values.interviewer_id),
    interviewer_email: isGuest ? textOf(values.interviewer_email) : null,
    interviewer_name: isGuest ? textOf(values.interviewer_name) : null,
    notes: textOf(values.notes),
  };
};

/** What was changed on the page. A change of the time or the place sends all of that along. */
export const toInterviewUpdate = (changes: Record<string, unknown>, values: FormValues): UpdateInterviewRequest => {
  const { status, rating, feedback, summary, questions, ...schedule } = changes;
  const { interviewer_id, ...request } = toScheduleRequest(values);
  return {
    ...Object.fromEntries(
      Object.entries({ status, rating, feedback, summary, questions }).filter(([, value]) => value !== undefined),
    ),
    ...(Object.keys(schedule).length > 0 && { ...request, ...(interviewer_id && { interviewer_id }) }),
  };
};
