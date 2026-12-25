import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Check, FileInput, Pencil, Plus, RefreshCw } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Banner } from "@/components/shared/Banner";
import { CheckField } from "@/components/shared/CheckField";
import { PageHeader } from "@/components/shared/PageHeader";
import { SectionCard } from "@/components/shared/SectionCard";
import { StatCardGrid } from "@/components/shared/StatCard";
import { ToneBadge } from "@/components/shared/StatusBadge";
import { TableSkeleton } from "@/components/Skeletons";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { DataGrid, type DataGridColumn } from "@/components/ui/data-grid";
import { useAction } from "@/hooks/useAction";
import { capitalize, inSentence, moduleLabel } from "@/lib/automations";
import { getErrorMessage } from "@/lib/errors";
import { formatCount } from "@/lib/format";
import type { Tone } from "@/lib/status";
import type { Catalogue } from "@/services/automationService";
import { templateService, type ImportRow, type TemplateInput } from "@/services/templateService";
import { TheirFileInput } from "./TheirFileInput";

type Status = ImportRow["status"];

/** What a record is called before and after it is brought in. */
const STATUSES: Record<Status, { tone: Tone; before: string; after: string }> = {
  new: { tone: "green", before: "New", after: "Added" },
  changed: { tone: "blue", before: "Changed", after: "Updated" },
  same: { tone: "gray", before: "Here already", after: "Here already" },
  problem: { tone: "red", before: "Problem", after: "Not Added" },
};

/** The pages of what was made, by what it is. */
const PAGES: Record<string, { list: string; one: (id: string) => string }> = {
  job: { list: "/dashboard/jobs", one: (id) => `/dashboard/jobs/${id}` },
  candidate: { list: "/dashboard/candidates", one: (id) => `/dashboard/candidates/${id}` },
};

const detailOf = ({ status, problems, changes, kept, filled_in }: ImportRow) => {
  if (status === "problem")
    return problems.map(({ label, text }) => (text.startsWith(label) ? text : `${label}: ${text}`)).join(". ");
  return [
    changes.length && `Changes: ${changes.join(", ")}`,
    kept.length && `Changed here, so it stays: ${kept.join(", ")}`,
    filled_in.length && `Not in the source, so this is used: ${filled_in.join(", ")}`,
  ]
    .filter(Boolean)
    .join(". ");
};

interface BringInPageProps {
  template: TemplateInput & { id: string };
  catalogue: Catalogue;
  /** The file, when it was chosen already. */
  text?: string;
  onBack: () => void;
  /** Opens the mapping, for when it doesn't fit the file yet. */
  onEdit: () => void;
}

/** Brings a file in through a mapping: first what would happen to each record, then it is done. */
export const BringInPage = ({ template, catalogue, text: given, onBack, onEdit }: BringInPageProps) => {
  const navigate = useNavigate();
  const { id, name, module } = template;
  const [text, setText] = useState<string>();
  const [rows, setRows] = useState<ImportRow[]>();
  const [problem, setProblem] = useState<string>();
  const [isChecking, setIsChecking] = useState(!!given);
  const [isDone, setIsDone] = useState(false);
  const [replaces, setReplaces] = useState(false);
  const bringing = useAction();
  const noun = inSentence(moduleLabel(catalogue, module));
  const page = PAGES[module];

  const check = useCallback(
    async (next: string, replace_edits = false) => {
      setIsChecking(true);
      setProblem(undefined);
      try {
        setRows(await templateService.checkImport(id, { text: next, replace_edits }));
        setText(next);
        setReplaces(replace_edits);
        setIsDone(false);
      } catch (error) {
        setProblem(getErrorMessage(error, "Couldn't read this file"));
      } finally {
        setIsChecking(false);
      }
    },
    [id],
  );

  useEffect(() => {
    if (given) check(given);
  }, [given, check]);

  const countOf = (status: Status) => rows?.filter((row) => row.status === status).length ?? 0;
  const ready = countOf("new") + countOf("changed");

  const handleBringIn = async () => {
    if (!text) return;
    const done = await bringing.run(() => templateService.importFile(id, { text, replace_edits: replaces }), {
      success: (result) =>
        `${formatCount(result.filter(({ status }) => status === "new").length, noun)} added, ${result.filter(({ status }) => status === "changed").length} updated`,
      failure: "The import failed",
    });
    if (!done) return;
    setRows(done);
    setIsDone(true);
  };

  const startAgain = () => {
    setRows(undefined);
    setText(undefined);
    setIsDone(false);
  };

  const labelOf = (status: Status) => STATUSES[status][isDone ? "after" : "before"];
  const gridRows = rows?.map((row) => ({
    ...row,
    id: String(row.row),
    state: labelOf(row.status),
    detail: detailOf(row),
  }));
  type Row = NonNullable<typeof gridRows>[number];
  const columns: DataGridColumn<Row>[] = [
    { field: "row", headerName: "Record", width: 100, filterable: false },
    {
      field: "label",
      headerName: moduleLabel(catalogue, module),
      width: 260,
      filterable: false,
      link: ({ record_id }) => (record_id && page ? page.one(record_id) : undefined),
    },
    ...(rows?.some(({ key }) => key) ? [{ field: "key", headerName: "Unique ID", width: 150, filterable: false }] : []),
    {
      field: "state",
      headerName: "Status",
      width: 130,
      renderCell: ({ status, state }) => <ToneBadge tone={STATUSES[status].tone}>{state}</ToneBadge>,
    },
    { field: "detail", headerName: "Details", width: 420, filterable: false },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Import File"
        description={`Through the mapping "${name}"`}
        onBack={onBack}
        actions={
          rows && (
            <>
              <Button variant="outline" disabled={bringing.busy} onClick={startAgain}>
                Choose Another File
              </Button>
              {isDone ? (
                page && <Button onClick={() => navigate(page.list)}>See All {capitalize(noun)}s</Button>
              ) : (
                <Button disabled={!ready || bringing.busy} loading={bringing.busy} onClick={handleBringIn}>
                  {!bringing.busy && <FileInput />}
                  Import {formatCount(ready, noun)}
                </Button>
              )}
            </>
          )
        }
      />
      {problem && <Banner tone="error" title={problem} />}
      {!rows &&
        (isChecking && given ? (
          <TableSkeleton label="Checking the file" />
        ) : (
          <SectionCard title="Source File" tone="purple">
            <TheirFileInput onText={(next) => check(next)} busy={isChecking} buttonText="Check File" />
          </SectionCard>
        ))}
      {rows && (
        <>
          <StatCardGrid
            cards={[
              { title: labelOf("new"), value: countOf("new"), icon: Plus, tone: "green" },
              { title: labelOf("changed"), value: countOf("changed"), icon: RefreshCw, tone: "blue" },
              { title: labelOf("same"), value: countOf("same"), icon: Check, tone: "gray" },
              { title: labelOf("problem"), value: countOf("problem"), icon: AlertTriangle, tone: "red" },
            ]}
          />
          {!isDone && (
            <Banner title="Nothing is saved yet">
              <p>
                {countOf("problem")
                  ? "Check the list. Records with a problem are left out, the others can come in."
                  : "Check the list, then start the import."}
              </p>
            </Banner>
          )}
          {!isDone && text && (replaces || rows.some(({ kept }) => kept.length > 0)) && (
            <Banner title="Somebody changed some of these here since the last file">
              <CheckField
                className="mt-1"
                label="Replace those changes with what the file says"
                checked={replaces}
                disabled={isChecking}
                onChange={(isOn) => check(text, isOn)}
              />
            </Banner>
          )}
          {countOf("problem") > 0 && (
            <Banner
              tone="warning"
              title={`${formatCount(countOf("problem"), "record")} can't come in like this`}
              action={
                <Button variant="outline" size="sm" onClick={onEdit}>
                  <Pencil />
                  Edit Mapping
                </Button>
              }
            >
              <p>The last column says why. Often a word to translate or a text for an empty field solves it.</p>
            </Banner>
          )}
          <Card>
            <CardContent className="p-0">
              <DataGrid rows={gridRows ?? []} columns={columns} />
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
};
