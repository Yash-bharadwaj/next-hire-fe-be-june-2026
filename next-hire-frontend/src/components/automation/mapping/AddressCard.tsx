import { SectionCard } from "@/components/shared/SectionCard";
import { ToneBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/hooks/use-confirm";
import { useAction } from "@/hooks/useAction";
import { templateService, type Incoming } from "@/services/templateService";
import { AddressField } from "./AddressField";

interface AddressCardProps {
  templateId: string;
  address: Incoming["address"];
  onChanged: () => Promise<unknown>;
}

/** The address where the other system can send its records to by itself, through this mapping. */
export const AddressCard = ({ templateId, address, onChanged }: AddressCardProps) => {
  const { busy, run } = useAction();
  const confirm = useConfirm();
  const isOpen = !!address?.is_active;

  const handleSwitch = async () => {
    const messages = {
      success: isOpen ? "Address turned off" : "Address turned on",
      failure: "Couldn't change the address",
    };
    if (await run(() => templateService.switchAddress(templateId, !isOpen), messages)) await onChanged();
  };

  const handleReplace = async () => {
    const agreed = await confirm({
      title: "Replace this address?",
      description: "The old one stops working at once. The other system needs the new one to go on.",
      confirmText: "Replace Address",
    });
    if (!agreed) return;
    const messages = { success: "New address created", failure: "Couldn't create a new address" };
    if (await run(() => templateService.replaceAddress(templateId), messages)) await onChanged();
  };

  return (
    <SectionCard
      title={
        <span className="flex flex-wrap items-center gap-2">
          Automatic Delivery
          <ToneBadge tone={isOpen ? "green" : "gray"}>{isOpen ? "On" : "Off"}</ToneBadge>
        </span>
      }
      tone="green"
      action={
        <Button variant="outline" size="sm" loading={busy} onClick={handleSwitch}>
          {isOpen ? "Turn Off Delivery" : "Turn On Delivery"}
        </Button>
      }
      contentClassName="space-y-4"
    >
      <p className="text-sm text-muted-foreground">
        The other system sends its records here by itself, and this mapping turns them into yours. One record or a list,
        as JSON, with a POST request. Your events notice them like anything else that is new.
      </p>
      {isOpen && (
        <AddressField
          url={address.url}
          busy={busy}
          onReplace={handleReplace}
          hint="Whoever has it can add records in your name, so only give it to that system."
        />
      )}
    </SectionCard>
  );
};
