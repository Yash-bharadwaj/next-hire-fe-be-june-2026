import { formatFullName } from "@/lib/format";
import { AlertCircle, CheckCircle, MessageSquare, Send, Undo2, User, Video } from "lucide-react";
import type { NoteRecord } from "@/components/NotesPanel";
import { shorten, type TimelineEvent } from "@/components/shared/Timeline";
import { getStatusLabel } from "@/lib/status";
import type { CandidateInterview, CandidateProfile, CandidateSubmission } from "@/services/candidateSearchService";

export const describeJob = ({ job }: CandidateSubmission, separator = " at ") =>
  [job?.title, job?.company_name].filter(Boolean).join(separator) || "Unknown job";

/** All notes on a candidate's submissions, and which submission each one belongs to. */
export const collectNotes = (submissions: CandidateSubmission[], userId?: string) => {
  const notes: NoteRecord[] = [];
  const submissionByNote: Record<string, string> = {};
  for (const submission of submissions) {
    for (const note of submission.notes_history ?? []) {
      submissionByNote[note.id] = submission.id;
      notes.push({
        ...note,
        title: note.title || describeJob(submission),
        author: note.by === userId ? "You" : note.author,
      });
    }
  }
  return { notes, submissionByNote };
};

/** Everything that happened with a candidate, from their profile, submissions and notes. */
export const getCandidateEvents = (
  candidate: CandidateProfile,
  submissions: CandidateSubmission[],
  interviews: CandidateInterview[],
  notes: NoteRecord[],
): TimelineEvent[] => {
  const events: TimelineEvent[] = [
    {
      label: "Profile Created",
      detail: `${formatFullName(candidate)} added to the talent pool`,
      at: candidate.created_at,
      tone: "green",
      icon: User,
    },
  ];

  for (const submission of submissions) {
    const job = describeJob(submission);
    const at = submission.updated_at;
    events.push({ label: "Submitted to Job", detail: job, at: submission.submitted_at, tone: "blue", icon: Send });
    if (submission.status === "hired") {
      events.push({ label: "Hired", detail: job, at, tone: "yellow", icon: CheckCircle });
    }
    if (submission.status === "rejected") {
      events.push({ label: "Not Selected", detail: job, at, tone: "red", icon: AlertCircle });
    }
    if (submission.status === "withdrawn") {
      events.push({ label: "Application Withdrawn", detail: job, at, tone: "gray", icon: Undo2 });
    }
  }

  for (const interview of interviews) {
    const submission = submissions.find(({ id }) => id === interview.submission_id);
    events.push({
      label: `${getStatusLabel("interviewType", interview.interview_type)} Interview`,
      detail: [submission && describeJob(submission), getStatusLabel("interview", interview.status)]
        .filter(Boolean)
        .join(", "),
      at: interview.scheduled_at,
      tone: "purple",
      icon: Video,
    });
  }

  for (const note of notes) {
    events.push({
      label: "Note Added",
      detail: shorten(note.content),
      at: note.at,
      tone: "orange",
      icon: MessageSquare,
    });
  }
  return events;
};
