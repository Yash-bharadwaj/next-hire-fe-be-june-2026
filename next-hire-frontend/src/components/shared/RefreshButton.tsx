import { RefreshCw } from "lucide-react";
import { IconButton } from "@/components/shared/IconButton";

/** Loads a list again. The arrow turns while it does. */
export const RefreshButton = ({ onClick, loading = false }: { onClick: () => void; loading?: boolean }) => (
  <IconButton
    label="Refresh"
    icon={RefreshCw}
    iconClassName={loading ? "animate-spin" : undefined}
    variant="outline"
    size="icon"
    disabled={loading}
    onClick={onClick}
  />
);
