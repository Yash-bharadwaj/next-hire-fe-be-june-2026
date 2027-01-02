import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/shared/PageHeader";
import { RowsEditor } from "@/components/shared/RowsEditor";
import { ErrorState } from "@/components/shared/States";
import { ValueFields } from "@/components/shared/ValueFields";
import { FormSkeleton } from "@/components/Skeletons";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useConfirm } from "@/hooks/use-confirm";
import { useAction } from "@/hooks/useAction";
import { PLACEMENT_TYPES_KEY, usePlacementTypes } from "@/hooks/usePlacements";
import type { RecordList, RecordRow } from "@/hooks/useRecordEdit";
import { useAskBeforeLeaving } from "@/hooks/useUnsavedChanges";
import { COMPENSATION_LIST, DOCUMENT_LIST, fromRows, NEW_TYPE, PERIOD_OPTIONS, toRows } from "@/lib/placementTypes";
import { statusOptions } from "@/lib/status";
import { cn } from "@/lib/utils";
import { findProblem, toFormValues, toServerValues, type FormField, type FormValues } from "@/lib/valueForm";
import { placementService, type PlacementTypeSetup } from "@/services/placementService";

const FIELDS: FormField[] = [
  { name: "name", label: "Name", required: true, placeholder: "Contract (1099) - USA" },
  { name: "placement_type", label: "Placement Type", type: "select", options: statusOptions("placementType") },
  {
    name: "country",
    label: "Country",
    type: "country",
    hint: "New placements in this country start with it. Leave it empty for all countries.",
  },
  { name: "pay_period", label: "Salary Is Paid", type: "select", options: PERIOD_OPTIONS },
];

interface Draft {
  id: string;
  values: FormValues;
  compensation: RecordRow[];
  documents: RecordRow[];
}

const toDraft = (type: PlacementTypeSetup): Draft => ({
  id: crypto.randomUUID(),
  values: toFormValues(FIELDS, type),
  compensation: toRows(COMPENSATION_LIST, type.compensation),
  documents: toRows(DOCUMENT_LIST, type.documents),
});

const fromDraft = ({ values, compensation, documents }: Draft) =>
  ({
    ...toServerValues(FIELDS, values),
    compensation: fromRows(COMPENSATION_LIST, compensation),
    documents: fromRows(DOCUMENT_LIST, documents),
  }) as unknown as PlacementTypeSetup;

const findRowProblem = ({ fields }: RecordList, rows: RecordRow[]) =>
  rows.map((row) => findProblem(fields, row)).find(Boolean);

const findDraftProblem = ({ values, compensation, documents }: Draft) =>
  findProblem(FIELDS, values) ??
  findRowProblem(COMPENSATION_LIST, compensation) ??
  findRowProblem(DOCUMENT_LIST, documents);

const Designer = ({ saved }: { saved: PlacementTypeSetup[] }) => {
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const { busy, run } = useAction();
  const [drafts, setDrafts] = useState(() => saved.map(toDraft));
  const [openId, setOpenId] = useState(drafts[0]?.id);
  const open = drafts.find(({ id }) => id === openId);
  const isChanged = JSON.stringify(drafts.map(fromDraft)) !== JSON.stringify(saved.map(toDraft).map(fromDraft));
  useAskBeforeLeaving(isChanged);

  const change = (changes: Partial<Draft>) =>
    setDrafts((known) => known.map((draft) => (draft.id === openId ? { ...draft, ...changes } : draft)));

  const add = () => {
    const draft = toDraft(NEW_TYPE);
    setDrafts((known) => [...known, draft]);
    setOpenId(draft.id);
  };

  const remove = async (draft: Draft) => {
    const agreed = await confirm({
      title: `Delete ${draft.values.name || "this placement type"}?`,
      description: "Placements that already use it keep their compensation and documents.",
      confirmText: "Delete",
      variant: "destructive",
    });
    if (!agreed) return;
    const left = drafts.filter(({ id }) => id !== draft.id);
    setDrafts(left);
    setOpenId(left[0]?.id);
  };

  const undo = () => {
    const before = saved.map(toDraft);
    setDrafts(before);
    setOpenId(before[0]?.id);
  };

  const save = async () => {
    const wrong = drafts.find(findDraftProblem);
    if (wrong) {
      setOpenId(wrong.id);
      toast.error(findDraftProblem(wrong));
      return;
    }
    const types = await run(() => placementService.savePlacementTypes(drafts.map(fromDraft)), {
      success: "Changes saved",
      failure: "Couldn't save the placement types",
    });
    if (types) queryClient.setQueryData(PLACEMENT_TYPES_KEY, types);
  };

  return (
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[280px_1fr]">
      <Card>
        <CardContent className="space-y-1 p-3">
          {drafts.map(({ id, values }) => (
            <button
              key={id}
              type="button"
              aria-pressed={id === openId}
              onClick={() => setOpenId(id)}
              className={cn(
                "w-full rounded-md px-3 py-2 text-left text-sm hover:bg-muted",
                id === openId && "bg-muted font-medium text-foreground",
              )}
            >
              {values.name || "New Placement Type"}
            </button>
          ))}
          <Button type="button" variant="outline" size="sm" className="mt-2 w-full" onClick={add}>
            <Plus />
            Create Placement Type
          </Button>
        </CardContent>
      </Card>

      <div className="min-w-0 space-y-4">
        {open && (
          <>
            <Card>
              <CardHeader className="flex-row items-center justify-between space-y-0">
                <CardTitle>{open.values.name || "New Placement Type"}</CardTitle>
                <Button type="button" variant="outline" size="sm" onClick={() => void remove(open)}>
                  <Trash2 />
                  Delete
                </Button>
              </CardHeader>
              <CardContent>
                <ValueFields
                  fields={FIELDS}
                  values={open.values}
                  disabled={busy}
                  onChange={(changes) => change({ values: { ...open.values, ...changes } })}
                />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Compensation</CardTitle>
                <CardDescription>
                  What the pay is made of. A value you leave empty is filled in on each placement.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <RowsEditor
                  list={COMPENSATION_LIST}
                  rows={open.compensation}
                  disabled={busy}
                  onChange={(compensation) => change({ compensation })}
                />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Onboarding Documents</CardTitle>
                <CardDescription>What is asked for before the first day.</CardDescription>
              </CardHeader>
              <CardContent>
                <RowsEditor
                  list={DOCUMENT_LIST}
                  rows={open.documents}
                  disabled={busy}
                  onChange={(documents) => change({ documents })}
                />
              </CardContent>
            </Card>
          </>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" disabled={!isChanged || busy} onClick={undo}>
            Undo Changes
          </Button>
          <Button type="button" disabled={!isChanged} loading={busy} onClick={() => void save()}>
            Save Changes
          </Button>
        </div>
      </div>
    </div>
  );
};

/** The kinds of employment of the company: what the pay is made of, and which documents are needed. */
const PlacementTypes = () => {
  const saved = usePlacementTypes();
  return (
    <div className="space-y-4">
      <PageHeader
        title="Placement Types"
        description="What the pay of a placement is made of and which documents are needed, for each kind of employment."
      />
      {saved.data ? (
        <Designer saved={saved.data} />
      ) : saved.loading ? (
        <FormSkeleton label="Loading placement types" />
      ) : (
        <ErrorState message={saved.error} onRetry={saved.refresh} />
      )}
    </div>
  );
};

export default PlacementTypes;
