import type { ReactNode } from "react";
import { Columns3, Rows3, Rows4, X } from "lucide-react";
import { IconButton } from "@/components/shared/IconButton";
import { SearchInput } from "@/components/shared/SearchInput";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { TableLayoutsMenu, type TableLayoutsMenuProps } from "@/components/ui/table-layouts-menu";
import type { RowHeight } from "@/hooks/useRowHeight";

const BAR = "flex min-h-14 flex-wrap items-center gap-2 border-b border-border px-3 py-2";

interface DataGridToolbarProps extends TableLayoutsMenuProps {
  search: string;
  onSearch: (search: string) => void;
  filterCount: number;
  onClear: () => void;
  columns: { field: string; headerName: string }[];
  hiddenColumns: Set<string>;
  onToggleColumn: (field: string) => void;
  rowHeight: RowHeight;
  onRowHeight: (rowHeight: RowHeight) => void;
  /** More buttons, such as an export. */
  tools?: React.ReactNode;
}

/** The bar above a table: search, columns, row height and saved layouts. */
export const DataGridToolbar = ({
  search,
  onSearch,
  filterCount,
  onClear,
  columns,
  hiddenColumns,
  onToggleColumn,
  rowHeight,
  onRowHeight,
  tools,
  ...layouts
}: DataGridToolbarProps) => (
  <div className={BAR}>
    <SearchInput value={search} onChange={onSearch} placeholder="Search this table" className="w-full sm:w-72" />
    {(filterCount > 0 || search) && (
      <Button variant="ghost" size="sm" onClick={onClear}>
        <X />
        {filterCount > 0 ? `Clear ${filterCount} filter${filterCount === 1 ? "" : "s"}` : "Clear search"}
      </Button>
    )}

    <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
      <IconButton
        label={rowHeight === "compact" ? "Taller rows" : "Compact rows"}
        icon={rowHeight === "compact" ? Rows3 : Rows4}
        variant="outline"
        size="icon"
        onClick={() => onRowHeight(rowHeight === "compact" ? "comfortable" : "compact")}
      />
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm">
            <Columns3 />
            Columns
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="max-h-80 w-52 overflow-y-auto">
          {columns
            .filter((column) => column.headerName)
            .map((column) => (
              <DropdownMenuCheckboxItem
                key={column.field}
                checked={!hiddenColumns.has(column.field)}
                onCheckedChange={() => onToggleColumn(column.field)}
                // Keep the menu open so several columns can be switched.
                onSelect={(event) => event.preventDefault()}
              >
                {column.headerName}
              </DropdownMenuCheckboxItem>
            ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <TableLayoutsMenu {...layouts} />
      {tools}
    </div>
  </div>
);

interface SelectionBarProps {
  count: number;
  onClear: () => void;
  /** Buttons for what can be done with the selected rows. */
  children: ReactNode;
}

/** Takes the toolbar's place, at the same height, while rows are selected. */
export const SelectionBar = ({ count, onClear, children }: SelectionBarProps) => (
  <div role="region" aria-label="Selected rows" className={`${BAR} bg-surface`}>
    <IconButton label="Clear selection" icon={X} onClick={onClear} />
    <span className="mr-2 text-sm font-medium text-foreground" aria-live="polite">
      {count} selected
    </span>
    {children}
  </div>
);
