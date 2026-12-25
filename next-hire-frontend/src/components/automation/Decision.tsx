import { Button } from "@/components/ui/button";
import { useAction } from "@/hooks/useAction";
import { outputService } from "@/services/automationActivityService";
import type { RunStep } from "@/services/automationService";

/** The person's yes or no to an action that was prepared. */
export const Decision = ({ step, onDecided }: { step: RunStep; onDecided: () => void }) => {
  const { busy, run: act } = useAction();
  const decide = async (approve: boolean) => {
    await act(() => outputService.decide(step.id, approve), {
      success: approve ? "Approved" : "Nothing will be done",
      failure: "Couldn't save your answer",
    });
    // Also when it failed: someone may have answered in another tab.
    onDecided();
  };
  return (
    <div className="flex flex-wrap gap-2">
      <Button size="sm" disabled={busy} onClick={() => decide(true)}>
        {step.problem?.code === "details_missing" ? "Send it as it is" : "Approve"}
      </Button>
      <Button size="sm" variant="outline" disabled={busy} onClick={() => decide(false)}>
        Say no
      </Button>
    </div>
  );
};
