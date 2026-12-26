import type { ReactNode } from "react";
import { EmptyState } from "@/components/shared/States";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

export interface SimpleColumn<T> {
  header: string;
  cell: (row: T) => ReactNode;
  align?: "left" | "center" | "right";
  /** Leaves the column out on a phone, where the others need the room. */
  hideOnPhone?: boolean;
  className?: string;
}

interface SimpleTableProps<T> {
  columns: SimpleColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  /** Shown when there are no rows. */
  emptyText?: string;
  onRowClick?: (row: T) => void;
}

const ALIGN = { left: "", center: "text-center", right: "text-right" };

const layoutOf = <T,>({ align = "left", hideOnPhone }: SimpleColumn<T>) =>
  cn(ALIGN[align], hideOnPhone && "hidden sm:table-cell");

/** A short list inside a page. For long lists with search, sorting and pages, use DataGrid. */
export const SimpleTable = <T,>({
  columns,
  rows,
  rowKey,
  emptyText = "Nothing here yet",
  onRowClick,
}: SimpleTableProps<T>) => {
  if (rows.length === 0) return <EmptyState compact title={emptyText} />;
  return (
    <Table>
      <TableHeader>
        <TableRow>
          {columns.map((column) => (
            <TableHead key={column.header} className={layoutOf(column)}>
              {column.header}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={rowKey(row)} className={cn(onRowClick && "cursor-pointer")} onClick={() => onRowClick?.(row)}>
            {columns.map((column) => (
              <TableCell key={column.header} className={cn(layoutOf(column), column.className)}>
                {column.cell(row)}
              </TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
};
