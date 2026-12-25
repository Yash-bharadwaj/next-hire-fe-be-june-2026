import { useState } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { Sparkles } from "lucide-react";
import { Banner } from "@/components/shared/Banner";
import { Field } from "@/components/shared/Field";
import { FormDialog } from "@/components/shared/FormDialog";
import { OptionSelect } from "@/components/shared/OptionSelect";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useAction } from "@/hooks/useAction";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useTemplates } from "@/hooks/useAutomations";
import { useDebounced } from "@/hooks/useDebounced";
import { useUnsavedChanges } from "@/hooks/useUnsavedChanges";
import { toastWithUndo } from "@/lib/toastWithUndo";
import { simulatorService } from "@/services/automationActivityService";
import { emailService, type EmailDraft } from "@/services/emailService";

/** What an email is about when it is not about a job. */
const NO_JOB = "none";

/** Chooses a candidate by name. The server does the searching. */
const CandidateField = ({ value, onChange }: { value: string; onChange: (id: string) => void }) => {
  const [search, setSearch] = useState("");
  const [name, setName] = useState<string>();
  const term = useDebounced(search, 300);
  const { data = [], isLoading } = useQuery({
    queryKey: ["emails", "candidates", term],
    queryFn: () => simulatorService.findRecords("candidate", term),
    placeholderData: keepPreviousData,
  });
  return (
    <Field label="To" required>
      <Combobox
        options={data.map(({ id, label }) => ({ value: id, label }))}
        value={value}
        selectedLabel={name}
        onChange={(id) => {
          setName(data.find((known) => known.id === id)?.label);
          onChange(id);
        }}
        onSearch={setSearch}
        loading={isLoading}
        placeholder="Choose a candidate"
        searchPlaceholder="Search by name..."
      />
    </Field>
  );
};

/** A few words from the person, from which the AI writes a first version. */
const AiWish = ({ onWrite, busy }: { onWrite: (wish: string) => void; busy: boolean }) => {
  const [wish, setWish] = useState("");
  const write = () => wish.trim() && onWrite(wish.trim());
  return (
    <div className="flex flex-col gap-2 rounded-lg border bg-muted/40 p-3 sm:flex-row">
      <Input
        autoFocus
        aria-label="What the email should say"
        value={wish}
        maxLength={1000}
        onChange={(event) => setWish(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Enter") return;
          event.preventDefault();
          write();
        }}
        placeholder="For example: ask when they could start, and thank them for the interview"
      />
      <Button type="button" variant="outline" onClick={write} disabled={!wish.trim()} loading={busy}>
        Write
      </Button>
    </div>
  );
};

interface EmailComposerProps {
  /** Left out where the person chooses who it is for. */
  candidateId?: string;
  submissionId?: string | null;
  /** To send something again. */
  start?: EmailDraft;
  onClose: () => void;
}

/** Writes an email to a candidate: by hand, from a template, or with the AI. */
export const EmailComposer = ({ candidateId = "", submissionId, start, onClose }: EmailComposerProps) => {
  const [to, setTo] = useState(candidateId);
  const [chosenJob, setChosenJob] = useState<string | undefined>(submissionId ?? undefined);
  const [templateId, setTemplateId] = useState("");
  const [draft, setDraft] = useState<EmailDraft>(start ?? { subject: "", text: "" });
  const [asksAi, setAsksAi] = useState(false);
  const { subject, text, missing = [] } = draft;

  const queryClient = useQueryClient();
  const filling = useAction();
  const sending = useAction();
  const { leave } = useUnsavedChanges({ subject, text });
  const templates = useTemplates();
  const { data: receiver } = useApiQuery({
    key: ["emails", "receiver", to],
    load: () => emailService.receiver(to),
    enabled: !!to,
    failureMessage: "Couldn't load the candidate",
  });

  const applications = receiver?.applications ?? [];
  // With one application there is nothing to choose, but it can be taken off.
  const job = chosenJob ?? (applications.length === 1 ? applications[0].id : NO_JOB);
  const about = { candidate_id: to, submission_id: job === NO_JOB ? undefined : job };
  const active = (templates.data?.templates ?? []).filter(({ kind, is_active }) => kind === "email" && is_active);
  // Most templates speak of the job, so they need one.
  const ready = active.filter(({ module }) => module === "candidate" || about.submission_id);
  const templateHint = !active.length
    ? "Create one in the Communication Manager."
    : ready.length < active.length && !!to
      ? "Choose a job to see more templates."
      : undefined;
  const cannotReceive = !!receiver && (!receiver.has_email || receiver.has_stopped);

  const change = (changes: Partial<EmailDraft>) => setDraft({ ...draft, ...changes, missing: undefined });
  const replaceDraft = (next: EmailDraft) => {
    const before = draft;
    setDraft(next);
    if (before.text.trim()) toastWithUndo("Your text was replaced", () => setDraft(before));
  };

  const applyTemplate = async (id: string) => {
    setTemplateId(id);
    const filled = await filling.run(() => emailService.draft(about, id), { failure: "Couldn't fill the template" });
    if (filled) replaceDraft(filled);
    else setTemplateId("");
  };
  const writeWithAi = async (wish: string) => {
    const written = await filling.run(() => emailService.draftWithAi(about, wish), {
      failure: "The AI couldn't write the email",
    });
    if (!written) return;
    replaceDraft(written);
    setAsksAi(false);
  };
  const send = async () => {
    const sent = await sending.run(() => emailService.send({ ...about, subject, text }), {
      success: `Email sent to ${receiver?.name}`,
      failure: "Couldn't send the email",
    });
    // One that couldn't be delivered is listed too.
    void queryClient.invalidateQueries({ queryKey: ["emails"] });
    if (sent) onClose();
  };

  return (
    <FormDialog
      size="lg"
      title="Compose Email"
      description="The candidate's answer arrives in your own mailbox."
      confirmText="Send Email"
      disabled={!receiver || cannotReceive || !subject.trim() || !text.trim()}
      busy={sending.busy}
      onConfirm={send}
      onClose={() => leave(onClose)}
    >
      {candidateId ? (
        <Field label="To">
          <Input value={receiver?.name ?? ""} readOnly />
        </Field>
      ) : (
        <CandidateField
          value={to}
          onChange={(id) => {
            setTo(id);
            setChosenJob(undefined);
            setTemplateId("");
          }}
        />
      )}
      {cannotReceive && (
        <Banner tone="warning">
          {receiver.has_email
            ? `${receiver.name} doesn't want emails from the app. Contact them yourself if it is about their application.`
            : `${receiver.name} has no email address. Add one on their page first.`}
        </Banner>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="About">
          <OptionSelect
            value={job}
            onChange={(next) => {
              setChosenJob(next);
              setTemplateId("");
            }}
            options={[
              { value: NO_JOB, label: "No Specific Job" },
              ...applications.map(({ id, label }) => ({ value: id, label })),
            ]}
            disabled={!to}
          />
        </Field>
        <Field label="Template" hint={templateHint}>
          <OptionSelect
            value={templateId}
            onChange={applyTemplate}
            options={ready.map(({ id, name }) => ({ value: id, label: name }))}
            disabled={!to || !ready.length || filling.busy}
            placeholder={ready.length ? "Start from a template" : "None to choose"}
          />
        </Field>
      </div>
      <Field label="Subject" required>
        <Input value={subject} maxLength={200} onChange={(event) => change({ subject: event.target.value })} />
      </Field>
      <Field
        label="Message"
        required
        labelAction={
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={!to}
            aria-expanded={asksAi}
            onClick={() => setAsksAi(!asksAi)}
          >
            <Sparkles />
            Write with AI
          </Button>
        }
      >
        <Textarea
          rows={10}
          value={text}
          maxLength={10_000}
          onChange={(event) => change({ text: event.target.value })}
          placeholder="Type your message here..."
        />
      </Field>
      {asksAi && <AiWish onWrite={writeWithAi} busy={filling.busy} />}
      {missing.length > 0 && (
        <Banner tone="warning" title="Some details are not known">
          {missing.join(", ")}. Read the text before you send it.
        </Banner>
      )}
    </FormDialog>
  );
};
