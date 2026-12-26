import { useState } from "react";
import { Pencil } from "lucide-react";
import { Field } from "@/components/shared/Field";
import { FormDialog } from "@/components/shared/FormDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useAction } from "@/hooks/useAction";
import { outputService, type EditedEmail } from "@/services/automationActivityService";
import type { RunStep } from "@/services/automationService";
import { receiverOf } from "./receiver";

type EmailRequest = Extract<NonNullable<RunStep["request"]>, { title: string }>;

const CHANGEABLE = ["heading", "text"];

/** The parts of an email whose words can be changed. Tables and lists stay as they are. */
const partsOf = ({ document, text }: EmailRequest) =>
  document
    ? document.blocks.flatMap((block, place) =>
        CHANGEABLE.includes(block.type) ? [{ place: String(place), text: block.text ?? "" }] : [],
      )
    : [{ place: "0", text: text ?? "" }];

interface EditEmailDialogProps {
  request: EmailRequest;
  busy: boolean;
  onSend: (edited: EditedEmail) => void;
  onClose: () => void;
}

const EditEmailDialog = ({ request, busy, onSend, onClose }: EditEmailDialogProps) => {
  const parts = partsOf(request);
  const [title, setTitle] = useState(request.title);
  const [texts, setTexts] = useState(() => Object.fromEntries(parts.map(({ place, text }) => [place, text])));
  const isComplete = [title, ...Object.values(texts)].every((text) => text.trim());
  return (
    <FormDialog
      size="lg"
      title="Edit Email"
      description={`This email goes to ${receiverOf(request)}. Your changes are only for this one.`}
      confirmText="Approve and Send"
      disabled={!isComplete}
      busy={busy}
      onConfirm={() => onSend({ title, texts })}
      onClose={onClose}
    >
      <Field label="Subject" required>
        <Input value={title} maxLength={200} onChange={(event) => setTitle(event.target.value)} />
      </Field>
      {parts.map(({ place, text }, index) => (
        <Field key={place} label={parts.length > 1 ? `Text ${index + 1}` : "Text"} required>
          <Textarea
            rows={Math.min(12, Math.max(2, Math.ceil(text.length / 80) + text.split("\n").length - 1))}
            value={texts[place]}
            onChange={(event) => setTexts({ ...texts, [place]: event.target.value })}
          />
        </Field>
      ))}
    </FormDialog>
  );
};

/** The person's yes or no to an action that was prepared. An email can be changed first. */
export const Decision = ({ step, onDecided }: { step: RunStep; onDecided: () => void }) => {
  const { busy, run: act } = useAction();
  const [editing, setEditing] = useState(false);
  const { request } = step;
  const email = step.kind === "email" && request && "title" in request ? request : null;
  const decide = async (approve: boolean, edited?: EditedEmail) => {
    await act(() => outputService.decide(step.id, approve, edited), {
      success: approve ? "Approved" : "Nothing will be done",
      failure: "Couldn't save your answer",
    });
    setEditing(false);
    // Also when it failed: someone may have answered in another tab.
    onDecided();
  };
  return (
    <div className="flex flex-wrap gap-2">
      <Button size="sm" disabled={busy} onClick={() => decide(true)}>
        {step.problem?.code === "details_missing" ? "Send as Is" : "Approve"}
      </Button>
      {email && (
        <Button size="sm" variant="outline" disabled={busy} onClick={() => setEditing(true)}>
          <Pencil />
          Edit
        </Button>
      )}
      <Button size="sm" variant="outline" disabled={busy} onClick={() => decide(false)}>
        Reject
      </Button>
      {editing && email && (
        <EditEmailDialog
          request={email}
          busy={busy}
          onSend={(edited) => decide(true, edited)}
          onClose={() => setEditing(false)}
        />
      )}
    </div>
  );
};
