import { useState } from "react";
import { ExternalLink } from "lucide-react";
import { IntegrationTitle } from "@/components/automation/integrations/IntegrationIcon";
import { SimpleTable, type SimpleColumn } from "@/components/shared/SimpleTable";
import { ValueFormDialog } from "@/components/shared/ValueFormDialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAction } from "@/hooks/useAction";
import { formatExactCurrency } from "@/lib/format";
import type { FormField } from "@/lib/valueForm";
import { aiService, type AiModel, type AiProvider } from "@/services/aiService";

const PRICE_FIELDS: FormField[] = [
  { name: "input", label: "Input", type: "number", required: true, hint: "Dollars per million tokens" },
  { name: "output", label: "Output", type: "number", required: true, hint: "Dollars per million tokens" },
];

interface ModelsDialogProps {
  provider: AiProvider;
  models: AiModel[];
  onDone: () => Promise<void>;
  onClose: () => void;
}

/** Everything that a provider offers with this key, and what it costs. */
export const ModelsDialog = ({ provider, models, onDone, onClose }: ModelsDialogProps) => {
  const [priced, setPriced] = useState<AiModel>();
  const { busy, runAndConfirm } = useAction();
  const { key, name, price_page } = provider;

  const columns: SimpleColumn<AiModel>[] = [
    {
      header: "Model",
      cell: ({ label, about, id }) => (
        <>
          <p className="font-medium">{label}</p>
          <p className="text-xs text-muted-foreground">{about ?? id.slice(id.indexOf("/") + 1)}</p>
        </>
      ),
    },
    { header: "For", cell: ({ kind }) => (kind === "search" ? "Matching" : "Text") },
    {
      header: "Input",
      align: "right",
      cell: ({ price }) => (price ? formatExactCurrency(price.input) : "–"),
    },
    {
      header: "Output",
      align: "right",
      cell: ({ price, kind }) => (price && kind === "text" ? formatExactCurrency(price.output) : "–"),
    },
    {
      header: "",
      align: "right",
      cell: (model) =>
        (!model.price || model.price_by) && (
          <Button size="sm" variant="outline" onClick={() => setPriced(model)}>
            {model.price ? "Change Price" : "Enter Price"}
          </Button>
        ),
    },
  ];

  const handleSave = async (values: Record<string, unknown>) => {
    const price = { input: Number(values.input), output: Number(values.output) };
    const isSaved = await runAndConfirm(() => aiService.savePrice(priced!.id, price), {
      success: "Price saved",
      failure: "Couldn't save the price",
    });
    if (!isSaved) return;
    await onDone();
    setPriced(undefined);
  };

  if (priced) {
    return (
      <ValueFormDialog
        title={`Price of ${priced.label}`}
        description="Without a price it can't be kept within your limits, so it can't be used."
        confirmText="Save"
        fields={PRICE_FIELDS}
        record={priced.price ?? undefined}
        busy={busy}
        onSave={handleSave}
        onClose={() => setPriced(undefined)}
      />
    );
  }
  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>
            <IntegrationTitle integration={{ key, icon: "sparkles", tone: "blue" }}>{name} Models</IntegrationTitle>
          </DialogTitle>
          <DialogDescription>
            Prices are for a million tokens, which is about 750,000 words.{" "}
            <a
              href={price_page}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
            >
              See the Price List
              <ExternalLink className="size-3" aria-hidden />
            </a>
          </DialogDescription>
        </DialogHeader>
        <SimpleTable columns={columns} rows={models} rowKey={({ id }) => id} emptyText="No models yet" />
      </DialogContent>
    </Dialog>
  );
};
