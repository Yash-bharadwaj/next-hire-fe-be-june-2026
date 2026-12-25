import type { ReactNode } from "react";
import { Copy, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Field } from "@/components/shared/Field";
import { IconButton } from "@/components/shared/IconButton";
import { Input } from "@/components/ui/input";

interface AddressFieldProps {
  url: string;
  hint: ReactNode;
  disabled?: boolean;
  busy: boolean;
  onReplace: () => void;
}

/** An address of ours to give to another system. */
export const AddressField = ({ url, hint, disabled, busy, onReplace }: AddressFieldProps) => {
  const handleCopy = async () => {
    await navigator.clipboard.writeText(url);
    toast.success("Address copied");
  };
  return (
    <Field label="Address" hint={hint}>
      <div className="flex gap-2">
        <Input
          readOnly
          value={url}
          aria-label="Address"
          disabled={disabled}
          onFocus={(event) => event.target.select()}
        />
        <IconButton
          label="Copy address"
          icon={Copy}
          variant="outline"
          size="icon"
          disabled={disabled}
          onClick={handleCopy}
        />
        <IconButton
          label="Make a new address"
          icon={RefreshCw}
          variant="outline"
          size="icon"
          disabled={busy}
          onClick={onReplace}
        />
      </div>
    </Field>
  );
};
