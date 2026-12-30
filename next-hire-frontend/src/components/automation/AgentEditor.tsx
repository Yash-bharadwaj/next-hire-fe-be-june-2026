import { useState } from "react";
import { Bot, Plus, Trash2 } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Banner } from "@/components/shared/Banner";
import { CheckField } from "@/components/shared/CheckField";
import { Field } from "@/components/shared/Field";
import { IconButton } from "@/components/shared/IconButton";
import { OptionSelect } from "@/components/shared/OptionSelect";
import { PageHeader } from "@/components/shared/PageHeader";
import { SectionCard } from "@/components/shared/SectionCard";
import { TagInput } from "@/components/shared/TagInput";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAction } from "@/hooks/useAction";
import { moduleReadings, recordFields, templateUrls, toOptions } from "@/lib/automations";
import { removeAt, replaceAt } from "@/lib/lists";
import { newAnswer, templateGap, withKeys } from "@/lib/templates";
import type { Catalogue } from "@/services/automationService";
import {
  templateService,
  type AgentAnswer,
  type AgentTrial,
  type Template,
  type TemplateContent,
  type TemplateInput,
} from "@/services/templateService";
import { AgentAnswers } from "./AgentAnswers";
import { AgentReach, hasReach } from "./AgentReach";
import { AiIsOff } from "./AiIsOff";
import { DetailText } from "./DetailText";
import { PrivateDetails } from "./PrivateDetails";
import { VersionsCard } from "./VersionsCard";

const MAX_ANSWERS = 10;

interface AnswerFieldsetProps {
  answer: AgentAnswer;
  catalogue: Catalogue;
  onChange: (answer: AgentAnswer) => void;
  onRemove: () => void;
}

/** One thing that the agent has to say, and in which form. */
const AnswerFieldset = ({ answer, catalogue, onChange, onRemove }: AnswerFieldsetProps) => (
  <section aria-label={answer.label || "New answer"} className="flex items-start gap-2 rounded-lg border p-3">
    <div className="grid min-w-0 flex-1 gap-3 sm:grid-cols-2">
      <Field label="Name" required>
        <Input
          value={answer.label}
          onChange={({ target }) => onChange({ ...answer, label: target.value })}
          maxLength={60}
          placeholder="Summary"
        />
      </Field>
      <Field label="Answer Type">
        <OptionSelect
          value={answer.type}
          onChange={(type) => onChange({ ...answer, type })}
          options={toOptions(catalogue.choices.answers)}
        />
      </Field>
      {answer.type === "choice" && (
        <Field label="Choices" required hint="Press Enter after each one." className="sm:col-span-2">
          <TagInput
            value={answer.options ?? []}
            onChange={(options) => onChange({ ...answer, options })}
            placeholder="Such as: Strong"
            tone="purple"
          />
        </Field>
      )}
      {answer.type === "table" && (
        <Field label="Columns" required hint="Press Enter after each one." className="sm:col-span-2">
          <TagInput
            value={answer.columns ?? []}
            onChange={(columns) => onChange({ ...answer, columns })}
            placeholder="Such as: Date"
            tone="blue"
          />
        </Field>
      )}
      <Field label="Explanation" className="sm:col-span-2">
        <Input
          value={answer.hint ?? ""}
          onChange={({ target }) => onChange({ ...answer, hint: target.value })}
          maxLength={300}
          placeholder="Such as: 0 to 100, or: three short sentences"
        />
      </Field>
    </div>
    <IconButton label="Remove Answer" icon={Trash2} danger onClick={onRemove} />
  </section>
);

/**
 * An agent as it is saved: every answer with its key, and choices or columns only where it has them. When it
 * runs is set in AI Workbench, so that is left out.
 */
const tidy = ({ kind, name, module, title, content }: TemplateInput): TemplateInput => ({
  kind,
  name,
  module,
  title,
  content: {
    ...content,
    answers: withKeys(content.answers ?? []).map(({ options, columns, ...answer }) => ({
      ...answer,
      ...(answer.type === "choice" && { options }),
      ...(answer.type === "table" && { columns }),
    })),
  },
});

interface AgentEditorProps {
  /** What is there at the start: the saved one, a copy or an empty one. */
  start: TemplateInput;
  /** Left out for a new one. */
  template?: Template;
  catalogue: Catalogue;
  onSaved: () => Promise<void>;
}

/** Makes or changes one AI agent: what it does, what it may read, and what it answers. */
export const AgentEditor = ({ start, template, catalogue, onSaved }: AgentEditorProps) => {
  const navigate = useNavigate();
  const [form, setForm] = useState(start);
  const [trial, setTrial] = useState<AgentTrial>();
  const saving = useAction();
  const trying = useAction();
  const { module, content } = form;
  const answers = content.answers ?? [];
  const readings = content.readings ?? [];
  const usedBy = template?.used_by ?? [];

  const change = (changes: Partial<TemplateInput>) => setForm((known) => ({ ...known, ...changes }));
  const setContent = (changes: Partial<TemplateContent>) => change({ content: { ...content, ...changes } });

  const store = async () => {
    const input = tidy(form);
    const saved = await (template ? templateService.update(template.id, input) : templateService.create(input));
    await onSaved();
    return saved;
  };

  const isComplete = (needsName: boolean) => {
    const gap = templateGap(catalogue, form) ?? (needsName && !form.name.trim() ? "Give the agent a name" : undefined);
    if (gap) toast.error(gap);
    return !gap;
  };

  const handleSave = async () => {
    if (!isComplete(true)) return;
    if (await saving.run(store, { success: "Saved", failure: "Couldn't save the agent" })) {
      navigate(templateUrls.list("agent"));
    }
  };

  const handleTry = async () => {
    if (!isComplete(false)) return;
    setTrial(undefined);
    const result = await trying.run(() => templateService.tryAgent(tidy(form)), {
      success: ({ problem }) => (problem ? "It could not answer" : "It answered"),
      failure: "Couldn't ask the agent",
    });
    if (result) setTrial(result);
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title={template ? "Edit AI Agent" : "Create AI Agent"}
        description={catalogue.choices.templates.find(({ key }) => key === "agent")?.description}
        onBack={() => navigate(templateUrls.list("agent"))}
        actions={
          <Button disabled={saving.busy} loading={saving.busy} onClick={handleSave}>
            Save
          </Button>
        }
      />
      {!catalogue.can_use_ai && <AiIsOff />}
      {usedBy.length > 0 && (
        <Banner title={`Used by ${usedBy.join(", ")}`}>
          <p>What you change here counts from the next time it runs.</p>
        </Banner>
      )}
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="min-w-0 space-y-4">
          <SectionCard title="Basics" contentClassName="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Name" required>
                <Input
                  value={form.name}
                  onChange={({ target }) => change({ name: target.value })}
                  maxLength={120}
                  placeholder="Only you see this"
                />
              </Field>
              <Field
                label="About"
                required
                hint={template ? "This stays as it is, because events rely on it." : undefined}
              >
                <OptionSelect
                  value={module}
                  onChange={(next) =>
                    change({
                      module: next,
                      content: { ...content, include: [], readings: [], search_web: undefined, shown_in: undefined },
                    })
                  }
                  options={toOptions(catalogue.modules)}
                  disabled={!!template}
                  placeholder="Choose what it is about"
                />
              </Field>
            </div>
            <DetailText
              label="Instructions"
              required
              rows={6}
              value={content.instructions ?? ""}
              onChange={(instructions) => setContent({ instructions })}
              fields={recordFields(catalogue, module)}
              maxLength={5000}
              hint="Write it as you would to a new colleague: what to look at, what matters, and what to leave out. A detail that you insert is filled in from the record."
              placeholder="Compare the candidate with the job. Look at the primary skills first…"
            />
            {hasReach(catalogue, module) && (
              <AgentReach module={module} content={content} catalogue={catalogue} onChange={setContent} />
            )}
          </SectionCard>

          <SectionCard title="Answers" tone="blue" contentClassName="space-y-3">
            <p className="text-sm text-muted-foreground">
              The next actions of an event can use each answer, such as in a task or an email.
            </p>
            {answers.map((answer, index) => (
              <AnswerFieldset
                key={index}
                answer={answer}
                catalogue={catalogue}
                onChange={(next) => setContent({ answers: replaceAt(answers, index, next) })}
                onRemove={() => setContent({ answers: removeAt(answers, index) })}
              />
            ))}
            <Button
              variant="outline"
              size="sm"
              disabled={answers.length >= MAX_ANSWERS}
              onClick={() => setContent({ answers: [...answers, newAnswer()] })}
            >
              <Plus />
              Add Answer
            </Button>
          </SectionCard>

          {module && (
            <SectionCard title="Data Access" tone="orange" contentClassName="space-y-4">
              {moduleReadings(catalogue, module).length > 0 && (
                <fieldset className="space-y-2">
                  <legend className="text-sm font-medium text-foreground/80">Longer texts</legend>
                  {moduleReadings(catalogue, module).map(({ key, label }) => (
                    <CheckField
                      key={key}
                      label={label}
                      checked={readings.includes(key)}
                      onChange={(isOn) =>
                        setContent({ readings: isOn ? [...readings, key] : readings.filter((other) => other !== key) })
                      }
                    />
                  ))}
                </fieldset>
              )}
              <PrivateDetails
                fields={recordFields(catalogue, module)}
                include={content.include ?? []}
                onChange={(include) => setContent({ include })}
                others="The agent reads all other details."
              />
              <p className="text-xs text-muted-foreground">
                What the agent reads is sent to the AI provider that your company chose in AI Models.
              </p>
            </SectionCard>
          )}
        </div>

        <div className="min-w-0 space-y-4 lg:sticky lg:top-4">
          <SectionCard title="Preview" tone="purple" contentClassName="space-y-3">
            <p className="text-sm text-muted-foreground">
              It reads your newest record and answers here. Nothing is saved or sent to anyone else.
            </p>
            <Button
              className="w-full"
              variant="outline"
              disabled={trying.busy || !catalogue.can_use_ai}
              loading={trying.busy}
              onClick={handleTry}
            >
              {!trying.busy && <Bot />}
              Preview the Answer
            </Button>
            {trial && (
              <>
                <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">
                  About: <span className="text-foreground">{trial.record}</span>
                </p>
                {trial.problem && (
                  <Banner tone="warning" title={trial.problem.title}>
                    <p>{trial.problem.advice}</p>
                  </Banner>
                )}
                <AgentAnswers answers={trial.answers} data={trial.data} web={trial.web} />
              </>
            )}
          </SectionCard>
          {template && (
            <VersionsCard
              queryKey={["automations", "versions", template.id]}
              load={() => templateService.listVersions(template.id)}
              onBringBack={({ number, content: { name, content: before } }) => {
                change({ name, content: before });
                toast.success(`Version ${number} is back in the editor. Save to use it.`);
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
};
