import { useState } from "react";
import { Copy, Pencil, Plus, Trash2, Workflow } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { IconButton } from "@/components/shared/IconButton";
import { PageHeader } from "@/components/shared/PageHeader";
import { SectionCard } from "@/components/shared/SectionCard";
import { StatCardGrid, type StatCardData } from "@/components/shared/StatCard";
import { ErrorState, RecordError } from "@/components/shared/States";
import { FormSkeleton, TableSkeleton } from "@/components/Skeletons";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { DataGrid, type DataGridColumn } from "@/components/ui/data-grid";
import { useConfirm } from "@/hooks/use-confirm";
import { useAction } from "@/hooks/useAction";
import { useCatalogue, useTemplates } from "@/hooks/useAutomations";
import { isAllowed } from "@/lib/access";
import { moduleLabel, recordFields, templateUrls, toShownText } from "@/lib/automations";
import { formatDateTime } from "@/lib/format";
import { emptyTemplate } from "@/lib/templates";
import type { Catalogue } from "@/services/automationService";
import {
  templateService,
  type Starter,
  type Template,
  type TemplateInput,
  type TemplateKind,
} from "@/services/templateService";
import { KIND_ICONS, NewTemplateDialog, StartLinks } from "./NewTemplateDialog";
import { TemplateEditor } from "./TemplateEditor";

interface TemplatesPageProps {
  title: string;
  description: string;
  /** Which templates this page is for. */
  kinds: TemplateKind[];
}

interface LoadedProps extends TemplatesPageProps {
  catalogue: Catalogue;
  templates: Template[];
  starters: Starter[];
  onChanged: () => Promise<void>;
}

const TONES: Record<TemplateKind, StatCardData["tone"]> = { email: "blue", document: "purple", mapping: "blue" };

const TemplateGrid = ({ kinds, templates, catalogue, onChanged }: Omit<LoadedProps, "title" | "description">) => {
  const navigate = useNavigate();
  const { runAndConfirm } = useAction();
  const confirm = useConfirm();
  const nameOfKind = (kind: TemplateKind) => catalogue.choices.templates.find(({ key }) => key === kind)?.label ?? kind;
  const isMapping = kinds.includes("mapping");

  const handleDelete = async (template: Template) => {
    const agreed = await confirm({
      title: `Delete ${template.name}?`,
      description: "This action cannot be undone.",
      confirmText: "Delete",
      variant: "destructive",
    });
    if (!agreed) return;
    const messages = { success: "Template deleted", failure: "Couldn't delete the template" };
    if (await runAndConfirm(() => templateService.remove(template.id), messages)) await onChanged();
  };

  const rows = templates.map((template) => ({
    ...template,
    kindName: nameOfKind(template.kind),
    title: toShownText(template.title, recordFields(catalogue, template.module)),
    about: moduleLabel(catalogue, template.module),
    used: template.used_by.length,
  }));
  type Row = (typeof rows)[number];

  const columns: DataGridColumn<Row>[] = [
    {
      field: "name",
      headerName: "Name",
      width: 220,
      filterable: false,
      link: ({ kind, id }) => templateUrls.edit(kind, id),
    },
    ...(isMapping
      ? []
      : [
          { field: "kindName", headerName: "Kind", width: 120 },
          { field: "title", headerName: "Subject or title", width: 260, filterable: false },
        ]),
    { field: "about", headerName: "About", width: 130 },
    {
      field: "used",
      headerName: "Used by",
      width: 200,
      filterable: false,
      format: ({ used_by }) => used_by.join(", ") || "Nothing yet",
    },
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
      width: 120,
      sortable: false,
      filterable: false,
      sticky: "right",
      renderCell: (row) => (
        <div className="flex gap-1">
          <IconButton label="Edit" icon={Pencil} onClick={() => navigate(templateUrls.edit(row.kind, row.id))} />
          <IconButton
            label="Make a copy"
            icon={Copy}
            onClick={() => navigate(templateUrls.create(row.kind, { copy: row.id }))}
          />
          {isAllowed(row, "automation.manageTemplate") && (
            <IconButton label="Delete" icon={Trash2} danger onClick={() => handleDelete(row)} />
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

const TemplateOverview = ({ title, description, ...loaded }: LoadedProps) => {
  const { kinds, templates, starters, catalogue } = loaded;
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
            New {kinds.length > 1 ? "template" : kinds[0]}
          </Button>
        }
      />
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
  const { kinds, title, description } = props;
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
      <FormSkeleton label="Loading template" />
    ) : (
      <div className="space-y-4">
        <PageHeader title={title} description={description} />
        <TableSkeleton label="Loading templates" />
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
        what="template"
        action={<Button onClick={() => navigate(templateUrls.list(kinds[0]))}>Back to {title}</Button>}
      />
    );
  }
  return (
    <TemplateEditor
      key={params.toString()}
      start={template ?? startOf(params, loaded)}
      template={template}
      catalogue={loaded.catalogue}
      onSaved={stored.refresh}
    />
  );
};
