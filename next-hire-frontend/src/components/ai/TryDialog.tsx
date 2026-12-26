import { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { ErrorState } from "@/components/shared/States";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { formatTokens } from "@/lib/ai";
import { getErrorMessage } from "@/lib/errors";
import { formatElapsed, formatExactCurrency } from "@/lib/format";
import { aiService, type AiExample, type AiFeature } from "@/services/aiService";

interface TryDialogProps {
  feature: AiFeature;
  onDone: () => Promise<void>;
  onClose: () => void;
}

/** Lets the chosen model do a made-up piece of work, so that its answer can be judged. */
export const TryDialog = ({ feature, onDone, onClose }: TryDialogProps) => {
  const [example, setExample] = useState<AiExample>();
  const [error, setError] = useState<string>();
  const { key, label } = feature;

  const ask = useCallback(async () => {
    setExample(undefined);
    setError(undefined);
    try {
      setExample(await aiService.tryFeature(key));
    } catch (problem) {
      setError(getErrorMessage(problem, "The model gave no answer"));
    }
    // What it used is counted, and a key that failed is marked.
    await onDone();
  }, [key, onDone]);

  useEffect(() => {
    void ask();
  }, [ask]);

  const facts = example && [
    example.ms && formatElapsed(example.ms),
    example.tokens !== null && `${formatTokens(example.tokens)} tokens`,
    example.cost !== null && formatExactCurrency(example.cost),
  ];
  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>Try {label}</DialogTitle>
          <DialogDescription>
            {feature.model?.label} answers a made-up example. It counts like any other use.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4" aria-live="polite">
          {error && <ErrorState compact title="No Answer" message={error} />}
          {!example && !error && (
            <p className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
              <Spinner className="size-4" />
              Waiting for the answer
            </p>
          )}
          {example && (
            <>
              <section className="space-y-1.5">
                <h3 className="text-sm font-medium">Example</h3>
                <p className="max-h-40 overflow-y-auto whitespace-pre-wrap rounded-lg bg-muted p-3 text-xs text-muted-foreground">
                  {example.question}
                </p>
              </section>
              <section className="space-y-1.5">
                <h3 className="text-sm font-medium">Answer</h3>
                <dl className="divide-y divide-border rounded-lg border border-border text-sm">
                  {example.lines.map(({ label: name, value }) => (
                    <div key={name} className="grid gap-1 p-3 sm:grid-cols-[10rem_minmax(0,1fr)]">
                      <dt className="text-muted-foreground">{name}</dt>
                      <dd className="whitespace-pre-wrap [overflow-wrap:anywhere]">{value}</dd>
                    </div>
                  ))}
                </dl>
              </section>
              <p className="text-xs text-muted-foreground">{facts?.filter(Boolean).join(" · ")}</p>
            </>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={onClose}>
              Close
            </Button>
            <Button onClick={ask} disabled={!example && !error}>
              <RefreshCw />
              Try Again
            </Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
};
