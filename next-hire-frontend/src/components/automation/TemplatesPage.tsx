import { useState } from "react";
import {
  AlertTriangle,
  Copy,
  FileInput,
  MessageSquareText,
  Pencil,
  Plus,
  Power,
  PowerOff,
  Trash2,
  Workflow,
} from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { IconButton } from "@/components/shared/IconButton";
import { PageHeader } from "@/components/shared/PageHeader";
import { SectionCard } from "@/components/shared/SectionCard";
import { StatCardGrid, type StatCardData } from "@/components/shared/StatCard";
import { ErrorState, RecordError } from "@/components/shared/States";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { FormSkeleton, TableSkeleton } from "@/components/Skeletons";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { DataGrid, type DataGridColumn } from "@/components/ui/data-grid";
import { useConfirm } from "@/hooks/use-confirm";
import { useAction } from "@/hooks/useAction";
import { useCatalogue, useTemplates } from "@/hooks/useAutomations";
import { isAllowed } from "@/lib/access";
import { capitalize, moduleLabel, recordFields, templateUrls, toShownText } from "@/lib/automations";
import { formatDateTime } from "@/lib/format";
import { emptyTemplate } from "@/lib/templates";
import type { Catalogue } from "@/services/automationService";
import {
  isMapping,
  templateService,
  type Starter,
  type Template,
  type TemplateInput,
  type TemplateKind,
} from "@/services/templateService";
import { BringInPage } from "./mapping/BringInPage";
import { MappingEditor } from "./mapping/MappingEditor";
import { KIND_ICONS, NewTemplateDialog, StartLinks } from "./NewTemplateDialog";
import { AgentEditor } from "./AgentEditor";
import { AiIsOff } from "./AiIsOff";
import { TemplateEditor } from "./TemplateEditor";

interface TemplatesPageProps {
  title: string;
  description: string;
  /** What one of them is called, such as "mapping". */
  noun: string;
  /** Which templates this page is for. */
  kinds: TemplateKind[];
}

interface LoadedProps extends TemplatesPageProps {
  catalogue: Catalogue;
  templates: Template[];
  starters: Starter[];
  onChanged: () => Promise<void>;
}

const TONES: Record<TemplateKind, StatCardData["tone"]> = {
  email: "blue",
  document: "purple",
  import: "purple",
  mapping: "blue",
  agent: "purple",
};

const TemplateGrid = ({ kinds, noun, templates, catalogue, onChanged }: Omit<LoadedProps, "title" | "description">) => {
  const navigate = useNavigate();
  const { runAndConfirm } = useAction();
  const confirm = useConfirm();
  const nameOfKind = (kind: TemplateKind) => catalogue.choices.templates.find(({ key }) => key === kind)?.label ?? kind;

  const handleDelete = async (template: Template) => {
    const agreed = await confirm({
      title: `Delete ${template.name}?`,
      description: "This action cannot be undone.",
      confirmText: "Delete",
      variant: "destructive",
    });
    if (!agreed) return;
    const messages = { success: `${capitalize(noun)} deleted`, failure: `Couldn't delete the ${noun}` };
    if (await runAndConfirm(() => templateService.remove(template.id), messages)) await onChanged();
  };

  const handleSwitch = async ({ id, name, is_active }: Template) => {
    const messages = {
      success: is_active ? `${name} is off. It can't be chosen any more.` : `${name} is on`,
      failure: `Couldn't switch the ${noun}`,
    };
    if (await runAndConfirm(() => templateService.switch(id, !is_active), messages)) await onChanged();
  };

  const rows = templates.map((template) => ({
    ...template,
    kindName: nameOfKind(template.kind),
    title: toShownText(template.title, recordFields(catalogue, template.module)),
    about: moduleLabel(catalogue, template.module),
    used: template.used_by.length,
    answers: (template.content.answers ?? []).map(({ label }) => label).join(", "),
    answered: template.results?.done ?? 0,
    failed: template.results?.failed ?? 0,
  }));
  type Row = (typeof rows)[number];

  const hasAgents = kinds.includes("agent");
  const columns: DataGridColumn<Row>[] = [
    {
      field: "name",
      headerName: "Name",
      width: 220,
      filterable: false,
      link: ({ kind, id }) => templateUrls.edit(kind, id),
    },
    ...(kinds.length > 1 ? [{ field: "kindName", headerName: "Kind", width: 160 }] : []),
    ...(hasAgents
      ? [
          { field: "answers", headerName: "Answers", width: 260, filterable: false },
          { field: "answered", headerName: "Answered (30 days)", width: 170, filterable: false },
          { field: "failed", headerName: "No answer (30 days)", width: 170, filterable: false },
        ]
      : []),
    ...(kinds.some(isMapping) || hasAgents
      ? []
      : [{ field: "title", headerName: "Subject or title", width: 260, filterable: false }]),
    { field: "about", headerName: "About", width: 130 },
    {
      field: "used",
      headerName: "Used by",
      width: 200,
      filterable: false,
      format: ({ kind, used_by }) => (kind === "import" ? "Files you bring in" : used_by.join(", ") || "Nothing yet"),
    },
    {
      field: "is_active",
      headerName: "Status",
      width: 110,
      filterable: false,
      renderCell: ({ is_active }) => <StatusBadge kind="setup" value={is_active ? "active" : "inactive"} />,
    },
    { field: "version", headerName: "Version", width: 100, filterable: false },
    {
      field: "updated_at",
      headerName: "Changed",
      width: 170,
      filterable: false,
      format: ({ updated_at }) => formatDateTime(updated_at),
    },
    {
      field: "actions",
      headerName: "Actions",
      width: kinds.includes("import") ? 200 : 160,
      sortable: false,
      filterable: false,
      sticky: "right",
      renderCell: (row) => (
        <div className="flex gap-1">
          {row.kind === "import" && (
            <IconButton
              label="Bring in a file"
              icon={FileInput}
              onClick={() => navigate(templateUrls.bringIn(row.id))}
            />
          )}
          <IconButton label="Edit" icon={Pencil} onClick={() => navigate(templateUrls.edit(row.kind, row.id))} />
          <IconButton
            label="Make a copy"
            icon={Copy}
            onClick={() => navigate(templateUrls.create(row.kind, { copy: row.id }))}
          />
          {isAllowed(row, "automation.manageTemplate") && (
            <>
              <IconButton
                label={row.is_active ? "Turn off" : "Turn on"}
                icon={row.is_active ? PowerOff : Power}
                onClick={() => handleSwitch(row)}
              />
              <IconButton label="Delete" icon={Trash2} danger onClick={() => handleDelete(row)} />
            </>
          )}
        </div>
      ),
    },
  ];

  return (
    <Card>
      <CardContent className="p-0">
        <DataGrid rows={rows} columns={columns} />
      </CardContent>
    </Card>
  );
};

/** How the person's agents did in the last 30 days. */
const agentCards = (templates: Template[]): StatCardData[] => {
  const sumOf = (what: "done" | "failed") => templates.reduce((sum, { results }) => sum + (results?.[what] ?? 0), 0);
  return [
    { title: "Answered in 30 days", value: sumOf("done"), icon: MessageSquareText, tone: "blue" },
    { title: "No answer in 30 days", value: sumOf("failed"), icon: AlertTriangle, tone: "red" },
  ];
};

const TemplateOverview = ({ title, description, ...loaded }: LoadedProps) => {
  const { kinds, noun, templates, starters, catalogue } = loaded;
  const [starting, setStarting] = useState(false);
  const links = { kinds, starters, catalogue };
  return (
    <div className="space-y-4">
      <PageHeader
        title={title}
        description={description}
        actions={
          <Button onClick={() => setStarting(true)}>
            <Plus />
            New {noun}
          </Button>
        }
      />
      {kinds.includes("agent") && !catalogue.can_use_ai && <AiIsOff />}
      <StatCardGrid
        cards={[
          ...kinds.map((kind) => ({
            title: `${catalogue.choices.templates.find(({ key }) => key === kind)?.label ?? kind}s`,
            value: templates.filter((template) => template.kind === kind).length,
            icon: KIND_ICONS[kind],
            tone: TONES[kind],
          })),
          {
            title: "Used by an automation",
            value: templates.filter(({ used_by }) => used_by.length > 0).length,
            icon: Workflow,
            tone: "green" as const,
          },
          ...(kinds.includes("agent") ? agentCards(templates) : []),
        ]}
      />
      {templates.length ? (
        <TemplateGrid {...loaded} />
      ) : (
        <SectionCard title="Start with" tone="blue">
          <StartLinks {...links} />
        </SectionCard>
      )}
      {starting && <NewTemplateDialog {...links} onClose={() => setStarting(false)} />}
    </div>
  );
};

/** What a new template starts with: an example, a copy of another, or nothing. */
const startOf = (params: URLSearchParams, { kinds, catalogue, templates, starters }: LoadedProps): TemplateInput => {
  const kind = kinds.find((known) => known === params.get("kind")) ?? kinds[0];
  const copied = templates.find(({ id }) => id === params.get("copy"));
  const from = copied ?? starters.find(({ name, ...one }) => one.kind === kind && name === params.get("starter"));
  if (!from) return emptyTemplate(kind, catalogue);
  const { name, module, title, content } = from;
  return { kind: from.kind, name: copied ? `Copy of ${name}`.slice(0, 120) : name, module, title, content };
};

/** The page of some kinds of templates: all of them, or one of them to write. */
export const TemplatesPage = (props: TemplatesPageProps) => {
  const { kinds, noun, title, description } = props;
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const catalogue = useCatalogue();
  const stored = useTemplates();
  const id = params.get("template");

  const failed = [catalogue, stored].find(({ missing }) => missing);
  if (failed) {
    return (
      <div className="space-y-4">
        <PageHeader title={title} description={description} />
        <ErrorState message={failed.error} onRetry={() => [catalogue, stored].forEach(({ refresh }) => refresh())} />
      </div>
    );
  }
  if (!catalogue.data || !stored.data) {
    return id ? (
      <FormSkeleton label={`Loading ${noun}`} />
    ) : (
      <div className="space-y-4">
        <PageHeader title={title} description={description} />
        <TableSkeleton label={`Loading ${noun}s`} />
      </div>
    );
  }

  const loaded: LoadedProps = {
    ...props,
    catalogue: catalogue.data,
    templates: stored.data.templates.filter(({ kind }) => kinds.includes(kind)),
    starters: stored.data.starters,
    onChanged: stored.refresh,
  };
  if (!id) return <TemplateOverview {...loaded} />;

  const template = loaded.templates.find((one) => one.id === id);
  if (!template && id !== "new") {
    return (
      <RecordError
        what={noun}
        action={<Button onClick={() => navigate(templateUrls.list(kinds[0]))}>Back to {title}</Button>}
      />
    );
  }
  if (template?.kind === "import" && params.has("import")) {
    return (
      <BringInPage
        key={template.id}
        template={template}
        catalogue={loaded.catalogue}
        onBack={() => navigate(templateUrls.list("import"))}
        onEdit={() => navigate(templateUrls.edit("import", template.id))}
      />
    );
  }
  const start = template ?? startOf(params, loaded);
  const Editor = start.kind === "agent" ? AgentEditor : isMapping(start.kind) ? MappingEditor : TemplateEditor;
  return (
    <Editor
      key={params.toString()}
      start={start}
      template={template}
      catalogue={loaded.catalogue}
      onSaved={stored.refresh}
    />
  );
};
