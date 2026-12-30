import { useState } from "react";
import { Banner } from "@/components/shared/Banner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAction } from "@/hooks/useAction";
import { startGap, suggestedTrigger, whenText } from "@/lib/automations";
import type { Catalogue } from "@/services/automationService";
import { templateService, type AgentTrigger } from "@/services/templateService";
import { savedAgent, startHint, type Agent } from "./agentLook";
import { StartFields } from "./StartFields";

interface StartDialogProps {
  agent: Agent;
  catalogue: Catalogue;
  onSaved: () => Promise<void>;
  onClose: () => void;
}

/** Asks when an agent runs as it is turned on, because one that nobody starts does nothing. */
export const StartDialog = ({ agent, catalogue, onSaved, onClose }: StartDialogProps) => {
  const saved = savedAgent(agent);
  const isOn = !!saved?.is_active;
  const [trigger, setTrigger] = useState<AgentTrigger | null>(() => suggestedTrigger(catalogue, agent));
  const [problem, setProblem] = useState<string>();
  const { busy, run } = useAction();

  const store = () => {
    if (saved) return templateService.setTrigger(saved.id, trigger);
    const { kind, name, module, title, content } = agent;
    return templateService.create({ kind, name, module, title, content, trigger });
  };

  const handleSubmit = async () => {
    const gap = startGap(catalogue, trigger);
    setProblem(gap);
    if (gap) return;
    const done = await run(store, {
      success: `${agent.name} is on. ${trigger ? `It runs ${whenText(catalogue, trigger)}.` : startHint(catalogue, agent.module, null, agent.content)}`,
      failure: "Couldn't turn on the agent",
    });
    if (!done) return;
    await onSaved();
    onClose();
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="[overflow-wrap:anywhere]">
            {isOn ? `When ${agent.name} Runs` : `Turn On ${agent.name}`}
          </DialogTitle>
          <DialogDescription>Choose what starts it. You can change this at any time in its settings.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void handleSubmit();
          }}
        >
          <StartFields
            catalogue={catalogue}
            module={agent.module}
            content={agent.content}
            trigger={trigger}
            onChange={setTrigger}
          />
          {problem && <Banner tone="error" title={problem} />}
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={busy} disabled={busy}>
              {isOn ? "Save" : "Turn On"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
