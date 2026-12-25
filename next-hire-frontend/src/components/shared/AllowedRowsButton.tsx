import type { ReactNode } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { isAllowed, type RuleName, type WithAccess } from "@/lib/access";

interface AllowedRowsButtonProps<T> {
  /** The selected rows. */
  rows: T[];
  rule: RuleName;
  /** Gets the rows this person may do this with. */
  onClick: (rows: T[]) => void;
  className?: string;
  children: ReactNode;
}

/** For the bar of selected rows: acts on the rows the person may change, and says how many when that isn't all. */
export function AllowedRowsButton<T extends WithAccess>({
  rows,
  rule,
  onClick,
  className,
  children,
}: AllowedRowsButtonProps<T>) {
  const allowed = rows.filter((row) => isAllowed(row, rule));
  return (
    <Button
      variant="outline"
      size="sm"
      className={className}
      disabled={allowed.length === 0}
      onClick={() => onClick(allowed)}
    >
      {children}
      {allowed.length < rows.length && ` (${allowed.length} of ${rows.length})`}
    </Button>
  );
}

interface DeleteSelectedButtonProps<T> {
  rows: T[];
  rule: RuleName;
  onDelete: (rows: T[]) => void;
}

/** The last button in the bar that appears when table rows are selected. */
export const DeleteSelectedButton = <T extends WithAccess>({ rows, rule, onDelete }: DeleteSelectedButtonProps<T>) => (
  <AllowedRowsButton
    rows={rows}
    rule={rule}
    onClick={onDelete}
    className="text-red-600 hover:bg-red-50 hover:text-red-700"
  >
    <Trash2 />
    Delete
  </AllowedRowsButton>
);
