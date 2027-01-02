import { Building2, Phone, Video, type LucideIcon } from "lucide-react";
import { formatPersonName } from "@/lib/format";
import { statusOptions } from "@/lib/status";
import type { Interview, InterviewType } from "@/services/interviewService";

export const TYPE_OPTIONS = statusOptions("interviewType");
export const STATUS_OPTIONS = statusOptions("interview");

export const TYPE_ICONS: Record<InterviewType, LucideIcon> = {
  video: Video,
  phone: Phone,
  in_person: Building2,
  technical: Video,
  behavioral: Video,
};

export const DEFAULT_MINUTES = 60;

/** Planned and still to come, so the candidate hears of every change. */
export const isAhead = ({ status, scheduled_at }: Interview) =>
  status === "scheduled" && new Date(scheduled_at) > new Date();

/** Only a scheduled or running interview can still be called off. */
export const canCancel = ({ status }: Interview) => status === "scheduled" || status === "in_progress";

export const getCandidateName = ({ submission }: Interview) =>
  [submission?.candidate?.first_name, submission?.candidate?.last_name].filter(Boolean).join(" ") ||
  "Unknown candidate";

export const getInterviewerName = ({ interviewer, interviewer_email, interviewer_name }: Interview) =>
  interviewer_email ? interviewer_name || interviewer_email : formatPersonName(interviewer) || "Not set";

export const getPlace = ({ interview_type, location, meeting_link }: Interview) => {
  if (interview_type === "phone") return "Phone call";
  if (interview_type === "in_person") return location || "Place not set";
  return meeting_link ? "Video call" : "Link not set";
};

export const byDate = (a: Interview, b: Interview) =>
  new Date(a.scheduled_at).getTime() - new Date(b.scheduled_at).getTime();
