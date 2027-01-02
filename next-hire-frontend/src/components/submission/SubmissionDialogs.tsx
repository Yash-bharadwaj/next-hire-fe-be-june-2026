import { useState } from "react";
import { toast } from "sonner";
import { FormDialog, ReassignDialog } from "@/components/shared/FormDialog";
import { OptionSelect } from "@/components/shared/OptionSelect";
import { Field } from "@/components/shared/Field";
import { Timeline } from "@/components/shared/Timeline";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useAction } from "@/hooks/useAction";
import { useMoveSubmission } from "@/hooks/useMoveSubmission";
import { getStatusLabel } from "@/lib/status";
import { recruiterService } from "@/services/recruiterService";
import type { Submission, SubmissionStatus } from "@/services/submissionService";
import { DECISION_STATUSES, getCandidateName, getSubmissionEvents } from "./submissionView";

interface SubmissionDialogProps {
  submission: Submission;
  onClose: () => void;
  onDone: () => void;
}

export const ChangeStatusDialog = ({ submission, onClose, onDone }: SubmissionDialogProps) => {
  const [status, setStatus] = useState<SubmissionStatus | "">(
    DECISION_STATUSES.includes(submission.status) ? submission.status : "",
  );
  const [note, setNote] = useState("");
  const { busy, run } = useAction();
  const moveSubmission = useMoveSubmission();

  const handleSave = async () => {
    if (!status) return;
    const outcome = await run(() => moveSubmission(submission.id, { status, notes: note.trim() || undefined }), {
      failure: "Couldn't update the status",
    });
    if (!outcome || outcome === "kept") return;
    toast.success(`Status changed to ${getStatusLabel("submission", status)}`);
    onDone();
  };

  return (
    <FormDialog
      title="Update Status"
      description={`Where ${getCandidateName(submission)}'s application stands`}
      confirmText="Update Status"
      disabled={!status || (status === submission.status && !note.trim())}
      busy={busy}
      onConfirm={handleSave}
      onClose={onClose}
    >
      <Field label="Status">
        <OptionSelect
          value={status}
          onChange={setStatus}
          placeholder={`Now: ${getStatusLabel("submission", submission.status)}`}
          options={DECISION_STATUSES.map((value) => ({ value, label: getStatusLabel("submission", value) }))}
        />
      </Field>
      <Field
        label="Note About This Change"
        hint={status === "withdrawn" ? "Optional. For example, why they withdrew" : "Optional"}
      >
        <Textarea rows={3} value={note} onChange={(event) => setNote(event.target.value)} />
      </Field>
    </FormDialog>
  );
};

export const AddNoteDialog = ({ submission, onClose, onDone }: SubmissionDialogProps) => {
  const [note, setNote] = useState("");
  const { busy, runAndConfirm } = useAction();

  const handleSave = async () => {
    const saved = await runAndConfirm(
      () => recruiterService.addSubmissionNote(submission.id, { content: note.trim() }),
      { success: "Note added", failure: "Couldn't add the note" },
    );
    if (saved) onDone();
  };

  return (
    <FormDialog
      title="Add Note"
      description={`About ${getCandidateName(submission)}'s application`}
      confirmText="Add Note"
      disabled={!note.trim()}
      busy={busy}
      onConfirm={handleSave}
      onClose={onClose}
    >
      <Field label="Note">
        <Textarea rows={4} value={note} onChange={(event) => setNote(event.target.value)} />
      </Field>
    </FormDialog>
  );
};

export const AddAttachmentDialog = ({ submission, onClose, onDone }: SubmissionDialogProps) => {
  const [url, setUrl] = useState("");
  const [name, setName] = useState("");
  const { busy, runAndConfirm } = useAction();

  const handleSave = async () => {
    const saved = await runAndConfirm(
      () =>
        recruiterService.addSubmissionAttachment(submission.id, { url: url.trim(), name: name.trim() || undefined }),
      { success: "Attachment added", failure: "Couldn't add the attachment" },
    );
    if (saved) onDone();
  };

  return (
    <FormDialog
      title="Add Attachment"
      description={`Link a file to ${getCandidateName(submission)}'s application`}
      confirmText="Add Attachment"
      disabled={!url.trim()}
      busy={busy}
      onConfirm={handleSave}
      onClose={onClose}
    >
      <Field label="Link">
        <Input type="url" placeholder="https://..." value={url} onChange={(event) => setUrl(event.target.value)} />
      </Field>
      <Field label="Name" hint="Optional">
        <Input value={name} onChange={(event) => setName(event.target.value)} />
      </Field>
    </FormDialog>
  );
};

/** Hands the job of this submission, with its whole pipeline, to another recruiter. */
export const ChangeAssignmentDialog = ({ submission, onClose, onDone }: SubmissionDialogProps) => {
  const { busy, runAndConfirm } = useAction();
  const handleReassign = async (assigned_to: string) => {
    const saved = await runAndConfirm(() => recruiterService.updateJob(submission.job_id, { assigned_to }), {
      success: "Assignment updated",
      failure: "Couldn't update the assignment",
    });
    if (saved) onDone();
  };
  return (
    <ReassignDialog
      description="Reassign the recruiter who owns this job's pipeline."
      currentId={submission.job?.assigned_to}
      busy={busy}
      onReassign={handleReassign}
      onClose={onClose}
    />
  );
};

export const SubmissionTimelineDialog = ({ submission, onClose }: Omit<SubmissionDialogProps, "onDone">) => (
  <Dialog open onOpenChange={onClose}>
    <DialogContent>
      <DialogHeader>
        <DialogTitle>Application Timeline</DialogTitle>
        <DialogDescription>
          {submission.job?.title} at {submission.job?.company_name}. Now:{" "}
          {getStatusLabel("submission", submission.status)}
        </DialogDescription>
      </DialogHeader>
      <Timeline events={getSubmissionEvents(submission)} />
      <DialogFooter>
        <Button onClick={onClose}>Close</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
);
