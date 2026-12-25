import { formatCount, formatFullName } from "@/lib/format";
import { getStatusLabel } from "@/lib/status";
import { shorten, Timeline, type TimelineEvent } from "@/components/shared/Timeline";
import { CalendarDays, Handshake, MessageSquare, Target, Users, Video } from "lucide-react";
import type { NoteRecord } from "@/components/NotesPanel";
import { Badge } from "@/components/ui/badge";
import type { Submission } from "@/services/submissionService";
import { getFunnelStage } from "./stages";

const INTERVIEW_STAGES = ["first_round", "technical_round", "final_round"];

interface TimelineJob {
  title: string;
  status: string;
  created_at: string;
}

const getEvents = (job: TimelineJob, submissions: Submission[], notes: NoteRecord[]): TimelineEvent[] => {
  const events: TimelineEvent[] = [];

  events.push({
    label: "Job Posted",
    detail: `${job.title} position created as ${getStatusLabel("job", job.status)}`,
    at: job.created_at,
    tone: "green",
    icon: CalendarDays,
  });

  if (submissions.length > 0) {
    const firstSourcing = [...submissions].sort(
      (a, b) => new Date(a.submitted_at || a.created_at).getTime() - new Date(b.submitted_at || b.created_at).getTime(),
    )[0];
    if (firstSourcing) {
      events.push({
        label: "First Candidate Sourced",
        detail: `${firstSourcing.candidate?.first_name || "Candidate"} ${firstSourcing.candidate?.last_name || ""} added to pipeline`,
        at: firstSourcing.submitted_at || firstSourcing.created_at,
        tone: "blue",
        icon: Users,
      });
    }
    const inInterview = submissions.filter((s) => INTERVIEW_STAGES.includes(getFunnelStage(s.status)));
    if (inInterview.length > 0) {
      events.push({
        label: `${formatCount(inInterview.length, "Candidate")} in Interview Rounds`,
        detail: `Candidates progressed to interview stages`,
        at: inInterview[0].updated_at || inInterview[0].created_at,
        tone: "purple",
        icon: Video,
      });
    }
    const offered = submissions.filter((s) => s.status === "offered");
    if (offered.length > 0) {
      events.push({
        label: `Offer Made to ${formatCount(offered.length, "Candidate")}`,
        detail: offered.map(({ candidate }) => formatFullName(candidate)).join(", "),
        at: offered[0].updated_at || offered[0].created_at,
        tone: "green",
        icon: Handshake,
      });
    }
    const hired = submissions.filter((s) => s.status === "hired");
    if (hired.length > 0) {
      events.push({
        label: `${formatCount(hired.length, "Candidate")} Hired`,
        detail: `Successfully placed for ${job.title}`,
        at: hired[0].updated_at || hired[0].created_at,
        tone: "yellow",
        icon: Target,
      });
    }
  }

  notes.forEach((note) => {
    events.push({
      label: "Note Added",
      detail: shorten(note.content),
      at: note.at,
      tone: "orange",
      icon: MessageSquare,
    });
  });

  return events;
};

interface JobTimelineTabProps {
  job: TimelineJob;
  submissions: Submission[];
  notes: NoteRecord[];
}

/** What has happened on a job so far, oldest first. */
export const JobTimelineTab = ({ job, submissions, notes }: JobTimelineTabProps) => {
  const events = getEvents(job, submissions, notes);

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h3 className="text-base font-semibold text-foreground">Job Timeline</h3>
        <Badge variant="outline" className="text-muted-foreground">
          {events.length} event{events.length !== 1 ? "s" : ""}
        </Badge>
      </div>

      <Timeline events={events} />
    </div>
  );
};
