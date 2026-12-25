import { Field } from "@/components/shared/Field";
import { DatePicker } from "@/components/shared/DatePicker";
import React, { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Calendar as CalendarIcon,
  Clock,
  Video,
  Phone,
  MapPin,
  User,
  Loader2,
} from "lucide-react";
import { useInterviewManagement } from "@/hooks/useInterviews";
import { InterviewType } from "@/services/interviewService";
import { useTeamMembers } from "@/hooks/useTeamMembers";
import { formatPersonName, toDayValue, toMoment } from "@/lib/format";

interface ScheduleInterviewDialogProps {
  isOpen: boolean;
  onClose: () => void;
  submission: {
    id: string;
    candidate?: {
      first_name: string;
      last_name: string;
      email: string;
    };
    job?: {
      title: string;
      company_name: string;
    };
  };
  onSuccess?: () => void;
}

export const ScheduleInterviewDialog: React.FC<
  ScheduleInterviewDialogProps
> = ({ isOpen, onClose, submission, onSuccess }) => {
  const [dateStr, setDateStr] = useState("");
  const [time, setTime] = useState("");
  const [duration, setDuration] = useState("60");
  const [interviewType, setInterviewType] = useState<InterviewType>("video");
  const [location, setLocation] = useState("");
  const [meetingLink, setMeetingLink] = useState("");
  const [notes, setNotes] = useState("");
  const [interviewerId, setInterviewerId] = useState("");

  const teamMembers = useTeamMembers();
  const { createInterview, loading } = useInterviewManagement();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!dateStr || !time) {
      return;
    }

    const trimmedMeetingLink = meetingLink.trim();

    const interviewData = {
      submission_id: submission.id,
      interview_type: interviewType,
      scheduled_at: toMoment(dateStr, time).toISOString(),
      duration_minutes: parseInt(duration),
      location: interviewType === "in_person" ? location : undefined,
      meeting_link:
        interviewType === "video" && trimmedMeetingLink
          ? trimmedMeetingLink
          : undefined,
      interviewer_id: interviewerId || undefined,
      notes,
    };

    const result = await createInterview(interviewData);

    if (result) {
      onSuccess?.();
      onClose();
      // Reset form
      setDateStr("");
      setTime("");
      setDuration("60");
      setInterviewType("video");
      setLocation("");
      setMeetingLink("");
      setNotes("");
      setInterviewerId("");
    }
  };

  const handleClose = () => {
    onClose();
    // Reset form
    setDateStr("");
    setTime("");
    setDuration("60");
    setInterviewType("video");
    setLocation("");
    setMeetingLink("");
    setNotes("");
    setInterviewerId("");
  };

  return (
    <Dialog open={isOpen} onOpenChange={handleClose}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CalendarIcon className="w-5 h-5 text-blue-600" />
            Schedule Interview
          </DialogTitle>
          <div className="text-sm text-muted-foreground mt-2 space-y-1">
            <p>
              <strong>Candidate:</strong> {submission.candidate?.first_name}{" "}
              {submission.candidate?.last_name}
            </p>
            <p>
              <strong>Position:</strong> {submission.job?.title} at{" "}
              {submission.job?.company_name}
            </p>
          </div>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Interview Type */}
          <Field label="Interview Type">
<Select
              value={interviewType}
              onValueChange={(value) =>
                setInterviewType(value as InterviewType)
              }
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="video">
                  <div className="flex items-center gap-2">
                    <Video className="w-4 h-4" />
                    Video Call
                  </div>
                </SelectItem>
                <SelectItem value="phone">
                  <div className="flex items-center gap-2">
                    <Phone className="w-4 h-4" />
                    Phone Call
                  </div>
                </SelectItem>
                <SelectItem value="in_person">
                  <div className="flex items-center gap-2">
                    <MapPin className="w-4 h-4" />
                    In Person
                  </div>
                </SelectItem>
                <SelectItem value="technical">
                  <div className="flex items-center gap-2">
                    <User className="w-4 h-4" />
                    Technical Interview
                  </div>
                </SelectItem>
                <SelectItem value="behavioral">
                  <div className="flex items-center gap-2">
                    <User className="w-4 h-4" />
                    Behavioral Interview
                  </div>
                </SelectItem>
              </SelectContent>
            </Select>
</Field>

          {/* Date and Time */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Field label="Date" htmlFor="date">
<DatePicker id="date" value={dateStr} min={toDayValue(new Date())} onChange={setDateStr} required />
</Field>

            <div className="space-y-2">
              <Label htmlFor="time">Time</Label>
              <div className="relative">
                <Clock className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-muted-foreground/70" />
                <Input
                  id="time"
                  type="time"
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                  className="pl-10"
                  required
                />
              </div>
            </div>
          </div>

          {/* Duration */}
          <Field label="Duration (minutes)">
<Select value={duration} onValueChange={setDuration}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="30">30 minutes</SelectItem>
                <SelectItem value="45">45 minutes</SelectItem>
                <SelectItem value="60">1 hour</SelectItem>
                <SelectItem value="90">1.5 hours</SelectItem>
                <SelectItem value="120">2 hours</SelectItem>
              </SelectContent>
            </Select>
</Field>

          {/* Location or Meeting Link */}
          {interviewType === "video" && (
            <Field label="Meeting Link" htmlFor="meeting-link" hint="Leave blank to auto-generate and email the link.">
<Input
                id="meeting-link"
                type="url"
                placeholder="https://zoom.us/j/... or https://meet.google.com/..."
                value={meetingLink}
                onChange={(e) => setMeetingLink(e.target.value)}
              />
</Field>
          )}

          {interviewType === "in_person" && (
            <Field label="Location" htmlFor="location">
<Input
                id="location"
                placeholder="Office address or meeting room"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                required
              />
</Field>
          )}

          <Field label="Interviewer (optional)" htmlFor="interviewer">
<Select value={interviewerId} onValueChange={setInterviewerId}>
              <SelectTrigger id="interviewer">
                <SelectValue placeholder="You" />
              </SelectTrigger>
              <SelectContent>
                {teamMembers.map((member) => (
                  <SelectItem key={member.id} value={member.id}>
                    {formatPersonName(member)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
</Field>

          {/* Notes */}
          <Field label="Notes (Optional)" htmlFor="notes">
<Textarea
              id="notes"
              placeholder="Any additional notes or instructions for the interview..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={3}
            />
</Field>

          {/* Action Buttons */}
          <div className="flex justify-end gap-3 pt-4 border-t">
            <Button type="button" variant="outline" onClick={handleClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={loading || !dateStr || !time}>
              {loading && <Loader2 className="animate-spin" />}
              Schedule Interview
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
};
