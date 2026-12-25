import type { ReactNode } from "react";
import { ErrorState } from "@/components/shared/States";
import { TableSkeleton } from "@/components/Skeletons";
import { Card, CardContent } from "@/components/ui/card";
import { DataGrid, type DataGridColumn } from "@/components/ui/data-grid";
import type { useServerTable } from "@/hooks/useServerTable";

interface ServerGridProps<Row extends { id: string }> {
  table: ReturnType<typeof useServerTable<Row>>;
  columns: DataGridColumn<Row>[];
  /** What is loading, for screen readers. */
  label: string;
  onRowClick?: (row: Row) => void;
  bulkActions?: (rows: Row[]) => ReactNode;
  /** More buttons above the table. */
  tools?: ReactNode;
  /** Shown instead of the table when there is nothing at all. */
  empty: ReactNode;
}

/** A list from the server in a card, from its first loading to its last page. */
export const ServerGrid = <Row extends { id: string }>({
  table: { rows, totalItems, loading, error, refresh, isFiltered, server },
  columns,
  label,
  onRowClick,
  bulkActions,
  tools,
  empty,
}: ServerGridProps<Row>) => (
  <Card>
    <CardContent className="p-0">
      {error && !rows.length ? (
        <ErrorState message={error} onRetry={refresh} />
      ) : loading && !rows.length && !isFiltered ? (
        <TableSkeleton label={label} />
      ) : totalItems > 0 || loading || isFiltered ? (
        <DataGrid
          rows={rows}
          columns={columns}
          server={server}
          onRowClick={onRowClick}
          bulkActions={bulkActions}
          tools={tools}
        />
      ) : (
        empty
      )}
    </CardContent>
  </Card>
);
