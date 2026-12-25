import { RemovableChip } from "@/components/shared/RemovableChip";
import { useAutomations } from "@/hooks/useAutomations";

/** Tells that a list only shows what one automation did. */
export const AutomationChip = ({ id, onRemove }: { id: string; onRemove: () => void }) => {
  const { data: automations } = useAutomations();
  const name = automations?.find((automation) => automation.id === id)?.name;
  return <RemovableChip label={`Event binding: ${name ?? "…"}`} onRemove={onRemove} />;
};
