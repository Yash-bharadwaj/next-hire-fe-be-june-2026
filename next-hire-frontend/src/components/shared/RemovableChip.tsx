import type { LucideIcon } from "lucide-react";
import { X } from "lucide-react";
import { ToneBadge } from "@/components/shared/StatusBadge";
import type { Tone } from "@/lib/status";

interface RemovableChipProps {
  label: string;
  icon?: LucideIcon;
  tone?: Tone;
  /** Leave out to show the chip without a remove button. */
  onRemove?: () => void;
}

/** A chip for a chosen filter, skill or location, with a button that takes it away. */
export const RemovableChip = ({ label, icon: Icon, tone = "green", onRemove }: RemovableChipProps) => (
  <ToneBadge tone={tone} className="gap-1.5 whitespace-normal py-1">
    {Icon && <Icon className="size-4 shrink-0" />}
    {label}
    {onRemove && (
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Remove ${label}`}
        className="-mr-1 rounded-full p-0.5 transition-colors hover:bg-black/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <X className="size-4" />
      </button>
    )}
  </ToneBadge>
);
