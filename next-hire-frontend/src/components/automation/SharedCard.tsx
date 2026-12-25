import { Copy } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { SectionCard } from "@/components/shared/SectionCard";
import { ToneBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import { useAction } from "@/hooks/useAction";
import { useSharedAutomations } from "@/hooks/useAutomations";
import { automationUrls } from "@/lib/automations";
import { automationService, type Catalogue, type SharedAutomation } from "@/services/automationService";
import { AutomationSentence } from "./AutomationSentence";

interface SharedCardProps {
  catalogue: Catalogue;
  onTaken: () => Promise<void>;
}

const SharedRow = ({ shared, catalogue, onTaken }: SharedCardProps & { shared: SharedAutomation }) => {
  const navigate = useNavigate();
  const { busy, run } = useAction();
  const { id, name, shared_by, event, taken, is_newer } = shared;

  const handleTake = async () => {
    const copy = await run(() => automationService.copy(id), {
      success: "The copy is yours. Check it, then turn it on.",
      failure: "Couldn't take a copy",
    });
    if (!copy) return;
    await onTaken();
    navigate(automationUrls.edit(copy.id));
  };

  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-3 py-4 first:pt-0 last:pb-0">
      <div className="min-w-0 flex-1 basis-60 space-y-1">
        <div className="flex flex-wrap items-center gap-2 font-medium text-foreground">
          {name}
          {taken && (
            <ToneBadge tone={is_newer ? "blue" : "green"}>{is_newer ? "Newer version" : "You have it"}</ToneBadge>
          )}
        </div>
        <AutomationSentence
          // It can be about an event that the colleague made.
          catalogue={event ? { ...catalogue, events: [...catalogue.events, event] } : catalogue}
          connections={[]}
          automation={shared}
        />
        <p className="text-xs text-muted-foreground">Shared by {shared_by}</p>
      </div>
      <Button variant="outline" size="sm" loading={busy} onClick={handleTake}>
        {!busy && <Copy />}
        {is_newer ? "Take the newer one" : taken ? "Take another copy" : "Take a copy"}
      </Button>
    </li>
  );
};

/** What colleagues share. A copy works with the person's own records, and stays when the colleague leaves. */
export const SharedCard = (props: SharedCardProps) => {
  const { data } = useSharedAutomations();
  if (!data?.length) return null;
  return (
    <SectionCard title="Shared by colleagues" tone="purple">
      <ul className="divide-y">
        {data.map((shared) => (
          <SharedRow key={shared.id} shared={shared} {...props} />
        ))}
      </ul>
    </SectionCard>
  );
};
