import { useMemo, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { FileInput } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Banner } from "@/components/shared/Banner";
import { Field } from "@/components/shared/Field";
import { OptionSelect } from "@/components/shared/OptionSelect";
import { PageHeader } from "@/components/shared/PageHeader";
import { SectionCard } from "@/components/shared/SectionCard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAction } from "@/hooks/useAction";
import { useUnsavedChanges } from "@/hooks/useUnsavedChanges";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useDebounced } from "@/hooks/useDebounced";
import { inSentence, moduleLabel, templateUrls, toOptions } from "@/lib/automations";
import { getErrorMessage } from "@/lib/errors";
import { formatCount } from "@/lib/format";
import { mappingGap, pathsIn, shownValue, sourceFields, tidy, withFile } from "@/lib/mappings";
import type { Catalogue } from "@/services/automationService";
import { templateService, type Template, type TemplateInput, type TheirFile } from "@/services/templateService";
import { CodeBox } from "../CodeBox";
import { VersionsCard } from "../VersionsCard";
import { BringInPage } from "./BringInPage";
import { IncomingCards } from "./IncomingCards";
import { LinkBoard } from "./LinkBoard";
import type { Result } from "./TargetRow";
import { TheirDataCard, type Origin } from "./TheirDataCard";

const COMES_IN = "Saved. See below how new records come in.";
/** In a menu, for no field at all. */
const NONE = "none";

/** What comes out of a mapping, for one of their records or for the person's newest one. */
const usePreview = (template: TemplateInput, record?: TheirFile["records"][number]) => {
  const settled = useDebounced(template);
  const { kind, module, content } = useMemo(() => tidy(settled), [settled]);
  const isReady = !!module && !!content.fields?.length && (kind === "mapping" || !!content.theirs);
  return useQuery({
    // The name isn't part of it, so typing it changes nothing here.
    queryKey: ["automations", "mapping-preview", kind, module, content, record],
    queryFn: async (): Promise<{ results: Map<string, Result>; body?: Record<string, unknown>; record?: string }> => {
      const input = { kind, module, title: "", name: "", content };
      if (kind === "import") {
        const { fields } = await templateService.previewImport(input, record);
        return { results: new Map(fields.map((field) => [field.name, field])) };
      }
      const { places, body, record: name } = await templateService.preview(input);
      return { results: new Map(places.map((place) => [place.name, place])), body, record: name };
    },
    enabled: isReady,
    placeholderData: keepPreviousData,
    // Our own record can have changed since.
    staleTime: kind === "import" ? Infinity : 0,
    gcTime: 60_000,
  });
};

const NO_RESULTS = new Map<string, Result>();

interface MappingEditorProps {
  /** What is there at the start: the saved one, a copy or an empty one. */
  start: TemplateInput;
  /** Left out for a new one. */
  template?: Template;
  catalogue: Catalogue;
  onSaved: () => Promise<void>;
}

/** Makes or changes one mapping: the other side's data, and a link for each field that gets a value. */
export const MappingEditor = ({ start, template, catalogue, onSaved }: MappingEditorProps) => {
  const navigate = useNavigate();
  const [form, setForm] = useState(start);
  const [savedId, setSavedId] = useState(template?.id);
  const [file, setFile] = useState<TheirFile & { text: string }>();
  const [index, setIndex] = useState(0);
  const [isReading, setIsReading] = useState(false);
  const [isBringingIn, setIsBringingIn] = useState(false);
  const [origin, setOrigin] = useState<Origin>();
  const saving = useAction();
  const { leave, markSaved } = useUnsavedChanges(form);

  const { module, content } = form;
  const kind = form.kind === "import" ? "import" : "mapping";
  const isImport = kind === "import";
  const kindLabel = catalogue.choices.templates.find(({ key }) => key === kind)?.label ?? kind;
  const kindName = inSentence(kindLabel);
  const usedBy = template?.used_by ?? [];
  const record = file?.records[index];

  const preview = usePreview(form, isImport ? record : undefined);
  const sample = useApiQuery({
    key: ["automations", "sample", module],
    load: () => templateService.sample(module),
    enabled: !isImport && !!module,
    failureMessage: "Couldn't load an example",
    missingShownByPage: true,
  });
  const examples = useMemo(() => {
    if (!isImport) return sample.data?.examples ?? {};
    const entries = (content.theirs?.fields ?? []).map(({ path, example }) => [
      path,
      shownValue(record ? record[path] : example),
    ]);
    return Object.fromEntries(entries) as Record<string, string>;
  }, [isImport, sample.data, content.theirs, record]);

  // A schema often has no examples. Then nothing can be said about what comes out.
  const results = useMemo(() => {
    const found = preview.data?.results ?? NO_RESULTS;
    if (!isImport || record) return found;
    const isKnown = (name: string) => {
      const paths = pathsIn(content.fields?.find((field) => field.name === name)?.text ?? "");
      return !paths.length || paths.some((path) => examples[path]);
    };
    return new Map([...found].filter(([name]) => isKnown(name)));
  }, [preview.data, isImport, record, content.fields, examples]);

  const change = (changes: Partial<TemplateInput>) => setForm((known) => ({ ...known, ...changes }));

  /** Reads a file for a mapping, and links what is recognised. */
  const read = async (text: string, into: TemplateInput, list?: string) => {
    if (!into.module) {
      toast.error(isImport ? "Choose the target first" : "Choose the source first");
      return false;
    }
    setIsReading(true);
    try {
      const found = await templateService.readFile({ kind, module: into.module, text, list });
      setFile({ ...found, text });
      setIndex(0);
      setForm((known) => ({ ...withFile(into, found), name: known.name }));
      return true;
    } catch (error) {
      toast.error(getErrorMessage(error, "Couldn't read this file"));
      return false;
    } finally {
      setIsReading(false);
    }
  };

  /** Our own side changes with it, so the links start again from the same file. */
  const handleModule = async (next: string) => {
    const empty = { ...form, module: next, content: { ...content, fields: isImport ? [] : content.fields } };
    if (!file) return change(isImport ? empty : { module: next });
    await read(file.text, { ...empty, content: {} }, content.theirs?.list);
  };

  /** Its example came from a system that can also give the next records. */
  const goesOn = !savedId && !!origin && origin.from !== "file";

  const store = async () => {
    const input = tidy(form);
    const saved = await (savedId ? templateService.update(savedId, input) : templateService.create(input));
    // Known first, so that saving again after a problem below doesn't make a second one.
    setSavedId(saved.id);
    markSaved();
    if (origin?.from === "message") await templateService.takeOverFirst(saved.id);
    if (origin?.from === "system") await templateService.saveFetch(saved.id, { ...origin.plan, is_active: false });
    setOrigin(undefined);
    await onSaved();
    return saved;
  };

  const handleSave = async (then: (id: string) => void, success = "Saved") => {
    const gap = mappingGap(catalogue, form) ?? (form.name.trim() ? undefined : `Give the ${kindName} a name`);
    if (gap) {
      toast.error(gap);
      return;
    }
    const saved = await saving.run(store, { success, failure: `Couldn't save the ${kindName}` });
    if (saved) then(saved.id);
  };

  if (isBringingIn && savedId) {
    return (
      <BringInPage
        template={{ ...form, id: savedId }}
        catalogue={catalogue}
        text={file?.text}
        onBack={() => setIsBringingIn(false)}
        onEdit={() => setIsBringingIn(false)}
      />
    );
  }

  const targets = isImport
    ? catalogue.imports.map((one) => ({ key: one.module, label: one.label }))
    : catalogue.modules;
  const canTellApart = (content.theirs?.fields ?? []).filter(
    ({ type, path }) => type !== "list" && !path.includes("[]"),
  );
  const canLink = isImport ? !!content.theirs : !!module;
  return (
    <div className="space-y-4">
      <PageHeader
        title={`${template ? "Edit" : "Create"} ${kindLabel}`}
        description={catalogue.choices.templates.find(({ key }) => key === kind)?.description}
        onBack={() => leave(() => navigate(templateUrls.list(kind)))}
        actions={
          <>
            {isImport && !!file?.count && (
              <Button variant="outline" disabled={saving.busy} onClick={() => handleSave(() => setIsBringingIn(true))}>
                <FileInput />
                Save and Import {formatCount(file.count, "Record")}
              </Button>
            )}
            <Button
              disabled={saving.busy}
              loading={saving.busy}
              onClick={() =>
                // How the next records come is chosen below, so the mapping stays open for that.
                goesOn
                  ? handleSave((id) => navigate(templateUrls.edit(kind, id), { replace: true }), COMES_IN)
                  : handleSave(() => navigate(templateUrls.list(kind)))
              }
            >
              Save
            </Button>
          </>
        }
      />
      {usedBy.length > 0 && (
        <Banner title={`Used by ${usedBy.join(", ")}`}>
          <p>What you change here counts from the next time it runs.</p>
        </Banner>
      )}
      <SectionCard title="Basics" contentClassName="grid gap-4 md:grid-cols-3">
        <Field label="Name" required>
          <Input
            value={form.name}
            onChange={({ target }) => change({ name: target.value })}
            maxLength={120}
            placeholder={isImport ? "Whose data it is, such as Acme jobs" : "Only you see this"}
          />
        </Field>
        <Field
          label={isImport ? "Target" : "Source"}
          required
          hint={savedId ? "This can't be changed after the first save." : undefined}
        >
          <OptionSelect
            value={module}
            onChange={handleModule}
            options={toOptions(targets)}
            disabled={!!savedId || isReading}
            placeholder={isImport ? "Choose the target" : "Choose the source"}
          />
        </Field>
        {isImport && content.theirs && (
          <Field
            label="Unique ID Field"
            hint={
              content.key
                ? "Tells the records apart. A later file updates what is here already."
                : module === "candidate"
                  ? "Without one, the email address tells who is here already."
                  : "Without one, the same record can be added twice."
            }
          >
            <OptionSelect
              value={content.key ?? NONE}
              onChange={(key) => change({ content: { ...content, key: key === NONE ? undefined : key } })}
              options={[
                { value: NONE, label: "None" },
                ...canTellApart.map(({ path }) => ({ value: path, label: path })),
              ]}
            />
          </Field>
        )}
      </SectionCard>
      <TheirDataCard
        kind={kind}
        theirs={content.theirs}
        file={file}
        index={index}
        onIndex={setIndex}
        busy={isReading}
        onText={(text) => read(text, form)}
        onList={(list) => file && read(file.text, form, list)}
        onOrigin={setOrigin}
      />
      {preview.error && <Banner tone="warning" title={getErrorMessage(preview.error, "Couldn't show the result")} />}
      {sample.missing && <Banner tone="warning" title={sample.error} />}
      {canLink && sourceFields(catalogue, form).length > 0 && (
        <LinkBoard
          template={form}
          catalogue={catalogue}
          examples={examples}
          results={results}
          isFetching={preview.isFetching}
          onChange={(fields) => change({ content: { ...content, fields } })}
        />
      )}
      {preview.data?.body && (
        <SectionCard title="Output Preview" tone="orange" contentClassName="space-y-2">
          <CodeBox label={`${moduleLabel(catalogue, module)}: ${preview.data.record}`}>
            {JSON.stringify(preview.data.body, null, 2)}
          </CodeBox>
        </SectionCard>
      )}
      {isImport && savedId && <IncomingCards templateId={savedId} catalogue={catalogue} />}
      {template && (
        <VersionsCard
          queryKey={["automations", "versions", template.id]}
          load={() => templateService.listVersions(template.id)}
          onBringBack={({ number, content }) => {
            // The file at hand may not be the one that this version was made for.
            setFile(undefined);
            change({ name: content.name, content: content.content });
            toast.success(`Version ${number} is back in the editor. Save to use it.`);
          }}
        />
      )}
    </div>
  );
};
