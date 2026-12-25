import { CheckCircle, MessageSquare, RefreshCw, Send, Upload, Video } from "lucide-react";
import { shorten, type TimelineEvent } from "@/components/shared/Timeline";
import { formatPersonName } from "@/lib/format";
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

/** Everything that happened with an application. */
export const getSubmissionEvents = (submission: Submission): TimelineEvent[] => {
  const { status_history = [], notes_history = [], attachments = [], latestInterview, reviewer } = submission;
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
  if (submission.reviewed_at) {
    events.push({
      label: "Reviewed",
      detail: reviewer ? `by ${formatPersonName(reviewer)}` : "",
      at: submission.reviewed_at,
      tone: "green",
      icon: CheckCircle,
    });
  }
  if (latestInterview) {
    events.push({
      label: "Interview Scheduled",
      detail: latestInterview.interview_type ? getStatusLabel("interviewType", latestInterview.interview_type) : "",
      at: latestInterview.scheduled_at,
      tone: "purple",
      icon: Video,
    });
  }
  return events;
};
