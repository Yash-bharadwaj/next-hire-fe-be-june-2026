import { CheckCircle, MessageSquare, RefreshCw, Send, Upload, Video } from "lucide-react";
import { shorten, type TimelineEvent } from "@/components/shared/Timeline";
import { formatDateTime, formatPersonName } from "@/lib/format";
import { getStatusLabel } from "@/lib/status";
import type { Submission, SubmissionStatus } from "@/services/submissionService";

/** The statuses a recruiter can give an application, in the order they usually happen. */
export const DECISION_STATUSES: SubmissionStatus[] = [
  "under_review",
  "shortlisted",
  "interview_scheduled",
  "interviewed",
  "offered",
  "hired",
  "rejected",
  "withdrawn",
];

export const getCandidateName = ({ candidate }: Submission) =>
  [candidate?.first_name, candidate?.last_name].filter(Boolean).join(" ") || "Unknown candidate";

export const describeSubmitter = (submitter: NonNullable<Submission["submitter"]>) => {
  const { vendorProfile } = submitter;
  if (vendorProfile) {
    const contact = vendorProfile.contact_person_name;
    return contact ? `${vendorProfile.company_name} (${contact})` : vendorProfile.company_name;
  }
  return formatPersonName(submitter);
};

/** The next one still to come. */
export const getNextInterview = ({ interviews = [] }: Submission) =>
  interviews.find(({ status, scheduled_at }) => status === "scheduled" && new Date(scheduled_at) > new Date());

/** Everything that happened with an application. */
export const getSubmissionEvents = (submission: Submission): TimelineEvent[] => {
  const { status_history = [], notes_history = [], attachments = [], interviews = [], reviewer } = submission;
  const events: TimelineEvent[] = [
    {
      label: "Submitted",
      detail: [submission.job?.title, submission.job?.company_name].filter(Boolean).join(" at "),
      at: submission.submitted_at,
      tone: "blue",
      icon: Send,
    },
  ];
  for (const change of status_history ?? []) {
    events.push({
      label: `Status changed to ${getStatusLabel("submission", change.to)}`,
      detail: change.notes ?? "",
      at: change.at,
      tone: "yellow",
      icon: RefreshCw,
    });
  }
  for (const note of notes_history ?? []) {
    events.push({
      label: `Note added by ${note.author}`,
      detail: shorten(note.content),
      at: note.at,
      tone: "orange",
      icon: MessageSquare,
    });
  }
  for (const file of attachments ?? []) {
    events.push({ label: "Document Uploaded", detail: file.name, at: file.at, tone: "purple", icon: Upload });
  }
  // A change of status is a review too, and is there already.
  if (submission.reviewed_at && !status_history?.length) {
    events.push({
      label: "Reviewed",
      detail: reviewer ? `by ${formatPersonName(reviewer)}` : "",
      at: submission.reviewed_at,
      tone: "green",
      icon: CheckCircle,
    });
  }
  for (const interview of interviews) {
    events.push({
      label: "Interview Scheduled",
      detail: [
        interview.interview_type && getStatusLabel("interviewType", interview.interview_type),
        `for ${formatDateTime(interview.scheduled_at)}`,
        interview.status !== "scheduled" && getStatusLabel("interview", interview.status),
      ]
        .filter(Boolean)
        .join(", "),
      at: interview.created_at,
      tone: "purple",
      icon: Video,
    });
  }
  return events;
};
