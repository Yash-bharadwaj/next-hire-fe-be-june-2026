import { useState } from "react";
import { ArrowDown, ArrowUp, Plus, Send, Sparkles, Trash2 } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Banner } from "@/components/shared/Banner";
import { Field } from "@/components/shared/Field";
import { IconButton } from "@/components/shared/IconButton";
import { OptionSelect } from "@/components/shared/OptionSelect";
import { PageHeader } from "@/components/shared/PageHeader";
import { SectionCard } from "@/components/shared/SectionCard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAction } from "@/hooks/useAction";
import { useUnsavedChanges } from "@/hooks/useUnsavedChanges";
import { inSentence, recordFields, templateUrls, toOptions } from "@/lib/automations";
import { moveBy, removeAt, replaceAt } from "@/lib/lists";
import { newBlock, templateGap } from "@/lib/templates";
import type { Catalogue, Version } from "@/services/automationService";
import {
  templateService,
  type Block,
  type Template,
  type TemplateContent,
  type TemplateInput,
} from "@/services/templateService";
import { AiIsOff } from "./AiIsOff";
import { BlockFields } from "./BlockFields";
import { DetailText } from "./DetailText";
import { LogoField } from "./LogoField";
import { OwnPageFields, UploadPage } from "./OwnPageFields";
import { TemplatePreview } from "./TemplatePreview";
import { VersionsCard } from "./VersionsCard";
import { WriteWithAiDialog } from "./WriteWithAiDialog";

const MAX_BLOCKS = 60;

interface PartProps {
  template: TemplateInput;
  catalogue: Catalogue;
  onChange: (content: TemplateContent) => void;
}

/** The parts of an email or document, in the order they appear. */
const Blocks = ({ template: { kind, module, content }, catalogue, onChange }: PartProps) => {
  const blocks = content.blocks ?? [];
  const change = (next: Block[]) => onChange({ ...content, blocks: next });
  const nameOf = (type: Block["type"]) => catalogue.choices.blocks.find(({ key }) => key === type)?.label ?? type;
  return (
    <SectionCard title="Content" tone="blue" contentClassName="space-y-3">
      {kind === "document" && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-dashed p-3">
          <p className="min-w-0 flex-1 basis-60 text-sm text-muted-foreground">
            Do you have a finished design, such as an offer letter of several pages? Use the file as it is.
          </p>
          <UploadPage label="Use HTML or Word File" onRead={(page) => onChange({ ...content, page })} />
        </div>
      )}
      {blocks.map((block, index) => (
        <section key={index} aria-label={`${nameOf(block.type)}, part ${index + 1}`} className="rounded-lg border p-3">
          <BlockFields
            block={block}
            module={module}
            catalogue={catalogue}
            onChange={(next) => change(replaceAt(blocks, index, next))}
            actions={
              <div className="flex">
                <IconButton
                  label="Move Up"
                  icon={ArrowUp}
                  disabled={index === 0}
                  onClick={() => change(moveBy(blocks, index, -1))}
                />
                <IconButton
                  label="Move Down"
                  icon={ArrowDown}
                  disabled={index === blocks.length - 1}
                  onClick={() => change(moveBy(blocks, index, 1))}
                />
                <IconButton label="Remove" icon={Trash2} danger onClick={() => change(removeAt(blocks, index))} />
              </div>
            }
          />
        </section>
      ))}
      <div className="flex flex-wrap gap-2">
        {catalogue.choices.blocks.map(({ key, label }) => (
          <Button
            key={key}
            variant="outline"
            size="sm"
            disabled={blocks.length >= MAX_BLOCKS}
            onClick={() => change([...blocks, newBlock(key)])}
          >
            <Plus />
            {label}
          </Button>
        ))}
      </div>
    </SectionCard>
  );
};

/** The paper of a document, and what stands on every sheet. */
const PaperFields = ({ template: { module, content }, catalogue, onChange }: PartProps) => {
  const { paper } = content;
  if (!paper) return null;
  const { paper_sizes, paper_directions } = catalogue.choices;
  const fields = recordFields(catalogue, module);
  return (
    <SectionCard title="Page" tone="orange" contentClassName="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Paper">
          <OptionSelect
            value={paper.size}
            onChange={(size) => onChange({ ...content, paper: { ...paper, size } })}
            options={toOptions(paper_sizes)}
          />
        </Field>
        <Field label="Direction">
          <OptionSelect
            value={paper.direction}
            onChange={(direction) => onChange({ ...content, paper: { ...paper, direction } })}
            options={toOptions(paper_directions)}
          />
        </Field>
      </div>
      {!content.page && (
        <>
          <DetailText
            label="Header"
            rows={2}
            value={content.header ?? ""}
            onChange={(header) => onChange({ ...content, header })}
            fields={fields}
            maxLength={1000}
            placeholder="Your agency's name and address"
          />
          <DetailText
            label="Footer"
            rows={2}
            value={content.footer ?? ""}
            onChange={(footer) => onChange({ ...content, footer })}
            fields={fields}
            maxLength={1000}
          />
        </>
      )}
    </SectionCard>
  );
};

interface TemplateEditorProps {
  /** What is there at the start: the saved one, a copy or an empty one. */
  start: TemplateInput;
  /** Left out for a new one. */
  template?: Template;
  catalogue: Catalogue;
  onSaved: () => Promise<void>;
}

/** Makes or changes one email or document, with the finished result beside it. */
export const TemplateEditor = ({ start, template, catalogue, onSaved }: TemplateEditorProps) => {
  const navigate = useNavigate();
  const [form, setForm] = useState(start);
  // A test saves first, so a new template can exist before this page is left.
  const [savedId, setSavedId] = useState(template?.id);
  const saving = useAction();
  const { leave, markSaved } = useUnsavedChanges(form);
  const testing = useAction();
  const [asking, setAsking] = useState(false);
  const { kind, module } = form;
  const kindLabel = catalogue.choices.templates.find(({ key }) => key === kind)?.label ?? kind;
  const kindName = inSentence(kindLabel);
  const usedBy = template?.used_by ?? [];

  const change = (changes: Partial<TemplateInput>) => setForm((known) => ({ ...known, ...changes }));
  const setContent = (next: TemplateContent) => change({ content: next });

  const store = async () => {
    const saved = await (savedId ? templateService.update(savedId, form) : templateService.create(form));
    setSavedId(saved.id);
    markSaved();
    await onSaved();
    return saved;
  };

  const isComplete = () => {
    const gap = templateGap(catalogue, form) ?? (form.name.trim() ? undefined : `Give the ${kindName} a name`);
    if (gap) toast.error(gap);
    return !gap;
  };

  const handleSave = async () => {
    if (!isComplete()) return;
    const messages = { success: "Saved", failure: `Couldn't save the ${kindName}` };
    if (await saving.run(store, messages)) navigate(templateUrls.list(kind));
  };

  const handleTest = async () => {
    if (!isComplete()) return;
    await testing.run(async () => templateService.sendTest((await store()).id), {
      success: (message) => message,
      failure: "Couldn't send the email",
    });
  };

  const handleBringBack = ({ number, content: { name, title, content } }: Version<TemplateInput>) => {
    change({ name, title, content });
    toast.success(`Version ${number} is back in the editor. Save to use it.`);
  };

  const isBusy = saving.busy || testing.busy;
  const shared = { template: form, catalogue, onChange: setContent };
  return (
    <div className="space-y-4">
      <PageHeader
        title={`${template ? "Edit" : "Create"} ${kindLabel}`}
        description={catalogue.choices.templates.find(({ key }) => key === kind)?.description}
        onBack={() => leave(() => navigate(templateUrls.list(kind)))}
        actions={
          <>
            <Button
              variant="outline"
              disabled={isBusy || !catalogue.can_use_ai || !module}
              title={module ? undefined : "Choose what it is about first"}
              onClick={() => setAsking(true)}
            >
              <Sparkles />
              Write with AI
            </Button>
            {kind === "email" && (
              <Button
                variant="outline"
                disabled={isBusy || !catalogue.can_send_email}
                loading={testing.busy}
                onClick={handleTest}
              >
                {!testing.busy && <Send />}
                Save and Email Me
              </Button>
            )}
            <Button disabled={isBusy} loading={saving.busy} onClick={handleSave}>
              Save
            </Button>
          </>
        }
      />
      {kind === "email" && !catalogue.can_send_email && (
        <Banner tone="warning" title="Emails are not set up on this server">
          <p>You can write and save this, but nothing is sent until the app has an email account.</p>
        </Banner>
      )}
      {usedBy.length > 0 && (
        <Banner title={`Used by ${usedBy.join(", ")}`}>
          <p>What you change here counts from the next time it runs.</p>
        </Banner>
      )}
      {!catalogue.can_use_ai && (
        <AiIsOff>You can write templates yourself. AI needs an API key of your company.</AiIsOff>
      )}
      <div className="grid items-start gap-4 lg:grid-cols-2">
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
                hint={savedId ? "This stays as it is, because events rely on it." : undefined}
              >
                <OptionSelect
                  value={module}
                  onChange={(next) => change({ module: next })}
                  options={toOptions(catalogue.modules)}
                  disabled={!!savedId}
                  placeholder="Choose what it is about"
                />
              </Field>
            </div>
            <DetailText
              label={kind === "email" ? "Subject" : "Title"}
              required
              value={form.title}
              onChange={(title) => change({ title })}
              fields={recordFields(catalogue, module)}
              maxLength={200}
            />
            {!form.content.page && (
              <LogoField value={form.content.logo} onChange={(logo) => setContent({ ...form.content, logo })} />
            )}
          </SectionCard>
          {form.content.page ? (
            <OwnPageFields
              page={form.content.page}
              module={module}
              catalogue={catalogue}
              onChange={(page) => setContent({ ...form.content, page })}
            />
          ) : (
            <Blocks {...shared} />
          )}
          <PaperFields {...shared} />
        </div>
        <div className="min-w-0 space-y-4 lg:sticky lg:top-4">
          <TemplatePreview template={form} catalogue={catalogue} />
          {template && (
            <VersionsCard
              queryKey={["automations", "versions", template.id]}
              load={() => templateService.listVersions(template.id)}
              onBringBack={handleBringBack}
            />
          )}
        </div>
      </div>
      {asking && (kind === "email" || kind === "document") && (
        <WriteWithAiDialog
          kind={kind}
          module={module}
          hasContent={
            !!form.content.page || (form.content.blocks ?? []).some((block) => "text" in block && !!block.text)
          }
          onWritten={({ name, title, blocks }) =>
            change({
              name: form.name.trim() ? form.name : name,
              title,
              content: { ...form.content, page: undefined, blocks },
            })
          }
          onClose={() => setAsking(false)}
        />
      )}
    </div>
  );
};
