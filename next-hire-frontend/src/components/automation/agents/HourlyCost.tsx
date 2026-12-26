import { useState } from "react";
import { CircleDollarSign } from "lucide-react";
import { toast } from "sonner";
import { Field } from "@/components/shared/Field";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useAction } from "@/hooks/useAction";
import { formatExactCurrency } from "@/lib/format";
import { templateService } from "@/services/templateService";

interface HourlyCostProps {
  cost: number | null;
  onSaved: () => Promise<void>;
}

/** What an hour of work costs, with which all agents count what they save. */
export const HourlyCost = ({ cost, onSaved }: HourlyCostProps) => {
  const [text, setText] = useState<string>();
  const { busy, runAndConfirm } = useAction();
  const close = () => setText(undefined);

  const handleSave = async () => {
    const next = text?.trim() ? Number(text) : null;
    if (next !== null && !(next > 0)) {
      toast.error("Enter an amount above 0, or leave it empty");
      return;
    }
    const messages = { success: "Cost per hour saved", failure: "Couldn't save the cost per hour" };
    if (!(await runAndConfirm(() => templateService.saveHourlyCost(next), messages))) return;
    await onSaved();
    close();
  };

  return (
    <>
      <Button variant="outline" onClick={() => setText(cost === null ? "" : String(cost))}>
        <CircleDollarSign />
        {cost === null ? "Set Cost per Hour" : `Cost per Hour: ${formatExactCurrency(cost)}`}
      </Button>
      <Dialog open={text !== undefined} onOpenChange={close}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cost per Hour</DialogTitle>
            <DialogDescription>
              What an hour of your work costs. All your agents use it to count what they save.
            </DialogDescription>
          </DialogHeader>
          <form
            className="flex flex-col gap-6"
            onSubmit={(event) => {
              event.preventDefault();
              void handleSave();
            }}
          >
            <Field
              label="Cost per Hour in US Dollars"
              hint="Cost savings = tasks done × minutes saved ÷ 60 × this amount, less what the AI cost."
            >
              <Input
                type="number"
                min={0}
                max={10000}
                step="any"
                value={text ?? ""}
                onChange={({ target }) => setText(target.value)}
                placeholder="20"
              />
            </Field>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={close}>
                Cancel
              </Button>
              <Button type="submit" loading={busy} disabled={busy}>
                Save
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
};
