import { LoadingBar } from "@/components/ui/spinner";
import { TableRowsSkeleton } from "@/components/Skeletons";
import { Link } from "react-router-dom";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DataGridColumnMenu } from "@/components/ui/data-grid-column-menu";
import { ListPagination } from "@/components/ui/list-pagination";
import { useRowHeight } from "@/hooks/useRowHeight";
import { useSavedLayouts } from "@/hooks/useSavedLayouts";
import type { FilterOption, ServerTable, TableQuery, TableSort } from "@/hooks/useServerTable";
import { ChevronDown, ChevronUp, SearchX } from "lucide-react";
import { EmptyState } from "@/components/shared/States";
import { Checkbox } from "@/components/ui/checkbox";
import { DataGridToolbar, SelectionBar } from "@/components/ui/data-grid-toolbar";
import { stickyClasses } from "@/components/ui/table-styles";
import { DEFAULT_PAGE_SIZE, layoutQuery, PAGE_SIZES, type TableView } from "@/lib/tableLayouts";
import { cn } from "@/lib/utils";

export interface DataGridColumn<Row> {
  field: string;
  headerName: string;
  width?: number;
  sortable?: boolean;
  filterable?: boolean;
  /** The API's name for this column, when it differs from `field`. Server tables only. */
  serverField?: string;
  /** Turns a stored value such as "full_time" into the text shown in the filter list. */
  filterLabel?: (value: string) => string;
  /** The text to show, when it differs from the value of `field`. */
  format?: (row: Row) => string | number | null | undefined;
  /** Makes the text a link to the page this gives. A row without a page keeps plain text. */
  link?: (row: Row) => string | undefined;
  /** A small sign behind the text, such as a lock. */
  mark?: (row: Row) => React.ReactNode;
  /** For anything other than text, such as a chip or buttons. */
  renderCell?: (row: Row) => React.ReactNode;
  // Pins the column to the edge of the table (e.g. "right" for an Actions
  // column) so it stays visible when the table scrolls horizontally,
  // instead of being scrolled out of view with no indication it exists.
  sticky?: "left" | "right";
  /** Never cut off, such as a date and time. */
  whole?: boolean;
  /** Left out until someone turns it on under "Columns". */
  hidden?: boolean;
}

export interface GridRow {
  id: string | number;
}

interface DataGridProps<Row extends GridRow> {
  rows: Row[];
  columns: DataGridColumn<Row>[];
  onRowClick?: (row: Row) => void;
  /** Buttons for what can be done with the selected rows. Rows can be selected only when this is given. */
  bulkActions?: (selectedRows: Row[]) => React.ReactNode;
  initialFilters?: Record<string, string[]>;
  /** More buttons above the table, such as an export. */
  tools?: React.ReactNode;
  /**
   * From useServerTable. When set, `rows` is one page and the server does the
   * paging, sorting, filtering and search. Without it the grid does all of
   * that itself on the full list in `rows`.
   */
  server?: ServerTable;
}

/** What a row holds for a column. Columns such as "actions" have no value. */
const valueOf = (row: GridRow, field: string) => (row as unknown as Record<string, unknown>)[field];

const isBlank = (value: unknown) => value === null || value === undefined || value === "";

/** Text on one line, cut off where the column ends. Hovering shows all of it (CutTextTooltip). */
const GridCell = <Row extends GridRow>({ column, row }: { column: DataGridColumn<Row>; row: Row }) => {
  if (column.renderCell) return column.renderCell(row);
  const value = column.format ? column.format(row) : valueOf(row, column.field);
  if (isBlank(value)) return "—";
  const text = {
    className: "block truncate",
    style: { maxWidth: column.width },
  };
  const page = column.link?.(row);
  const cell = page ? (
    <Link {...text} to={page} className="block truncate font-medium text-blue-600 hover:text-blue-800 hover:underline">
      {String(value)}
    </Link>
  ) : (
    <span {...text}>{String(value)}</span>
  );
  const mark = column.mark?.(row);
  if (!mark) return cell;
  return (
    <span className="flex items-center gap-1.5">
      <span className="min-w-0">{cell}</span>
      {mark}
    </span>
  );
};

/**
 * Wide text columns give way before the table has to scroll sideways, but not below this.
 * Badges, numbers and times keep their width, so there is none for them.
 */
const narrowestWidth = <Row extends GridRow>({ renderCell, whole, width = 0 }: DataGridColumn<Row>) =>
  !renderCell && !whole && width > 150 ? Math.max(100, width * 0.55) : undefined;

const NO_FILTERS: Record<string, string[]> = {};

// Blank values always go last, whichever way the column is sorted.
const compareValues = (a: unknown, b: unknown, direction: TableSort["direction"]): number => {
  if (isBlank(a) || isBlank(b)) return Number(isBlank(a)) - Number(isBlank(b));
  const result =
    typeof a === "number" && typeof b === "number"
      ? a - b
      : String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: "base" });
  return direction === "asc" ? result : -result;
};

/** Clicking a button or link in a row does only what that button or link does. */
const isOnControl = (event: React.MouseEvent) =>
  event.target instanceof Element && event.target.closest("a, button, input, [role=menu]") !== null;

/** Long tables scroll inside their card, so that the column names and the page buttons stay in view. */
const SCROLL_AREA = "md:max-h-[max(22rem,calc(100dvh-23rem))]";

const countFilters = (filters: Record<string, string[]>) => Object.values(filters).flat().length;

export const DataGrid = <Row extends GridRow>({
  rows,
  columns,
  onRowClick,
  bulkActions,
  initialFilters = NO_FILTERS,
  server,
  tools,
}: DataGridProps<Row>) => {
  const savedLayouts = useSavedLayouts();
  const [rowHeight, setRowHeight] = useRowHeight();
  // How the table looks until someone changes it or opens a layout.
  const [standardView] = useState<TableView>(() => ({
    filters: {},
    search: "",
    sort: null,
    pageSize: DEFAULT_PAGE_SIZE,
    hiddenColumns: columns.filter((column) => column.hidden).map((column) => column.field),
  }));
  const [openingView] = useState(savedLayouts.active ?? standardView);
  const [localQuery, setLocalQuery] = useState<TableQuery>(() => {
    const query = layoutQuery(openingView);
    return countFilters(initialFilters) > 0 ? { ...query, filters: initialFilters } : query;
  });
  const [selectedRows, setSelectedRows] = useState<Row[]>([]);
  const [hiddenColumns, setHiddenColumns] = useState(() => new Set(openingView.hiddenColumns));

  const setLocal = useCallback(
    (change: Partial<TableQuery>) => setLocalQuery((prev) => ({ ...prev, page: 1, ...change })),
    [],
  );
  const query = server?.query ?? localQuery;
  const setQuery = server?.setQuery ?? setLocal;
  const { search, sort, filters, pageSize } = query;

  // The name a column goes by in sort and filter settings.
  const queryField = (column: DataGridColumn<Row>) => (server ? (column.serverField ?? column.field) : column.field);

  // Compared by content, because pages pass a new object on every redraw.
  const initialFiltersKey = JSON.stringify(initialFilters);
  const appliedFiltersKey = useRef(initialFiltersKey);
  useEffect(() => {
    if (appliedFiltersKey.current === initialFiltersKey) return;
    appliedFiltersKey.current = initialFiltersKey;
    setLocal({ filters: JSON.parse(initialFiltersKey) });
  }, [initialFiltersKey, setLocal]);

  // Drop selections for rows that no longer exist (e.g. after a delete/refresh)
  useEffect(() => {
    setSelectedRows((prev) => {
      const kept = prev.filter((selected) => rows.some((row) => row.id === selected.id));
      return kept.length === prev.length ? prev : kept;
    });
  }, [rows]);

  const visibleColumns = useMemo(
    () => columns.filter((col) => !hiddenColumns.has(col.field)),
    [columns, hiddenColumns],
  );

  const matchingRows = useMemo(() => {
    if (server) return rows;
    const term = search.trim().toLowerCase();
    const activeFilters = Object.entries(filters).filter(([, values]) => values.length > 0);
    const matching = rows.filter(
      (row) =>
        (!term ||
          columns.some((column) => {
            const value = valueOf(row, column.field);
            return !isBlank(value) && String(value).toLowerCase().includes(term);
          })) &&
        activeFilters.every(([field, values]) => values.includes(String(valueOf(row, field)))),
    );
    if (!sort) return matching;
    return [...matching].sort((a, b) => compareValues(valueOf(a, sort.field), valueOf(b, sort.field), sort.direction));
  }, [server, rows, columns, search, filters, sort]);

  const totalItems = server ? server.totalItems : matchingRows.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  // Rows can disappear (a delete, a new search) while a later page is open.
  const currentPage = Math.min(query.page, totalPages);
  const pageStart = (currentPage - 1) * pageSize;
  const pageRows = server ? rows : matchingRows.slice(pageStart, pageStart + pageSize);

  const loadFilterOptions = async (column: DataGridColumn<Row>): Promise<FilterOption[]> => {
    if (server) {
      const options = await server.loadFilterOptions(queryField(column));
      return column.filterLabel
        ? options.map((option) => ({ ...option, label: column.filterLabel!(option.value) }))
        : options;
    }
    const values = rows
      .map((row) => valueOf(row, column.field))
      .filter((value) => !isBlank(value))
      .map(String);
    return [...new Set(values)]
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
      .map((value) => ({ value, label: value }));
  };

  const toggleSort = (field: string) =>
    setQuery({
      sort: { field, direction: sort?.field === field && sort.direction === "asc" ? "desc" : "asc" },
    });

  const SortIcon = sort?.direction === "asc" ? ChevronUp : ChevronDown;

  const toggleColumnVisibility = (field: string) => {
    setHiddenColumns((prev) => {
      const next = new Set(prev);
      if (!next.delete(field)) next.add(field);
      return next;
    });
  };

  const currentView: TableView = { filters, search, sort, pageSize, hiddenColumns: [...hiddenColumns] };

  const applyView = (view: TableView) => {
    // Ignore columns that were renamed or removed since the layout was saved.
    const known = new Set(columns.map(queryField));
    setQuery({
      ...layoutQuery(view),
      filters: Object.fromEntries(Object.entries(view.filters).filter(([field]) => known.has(field))),
      sort: view.sort && known.has(view.sort.field) ? view.sort : null,
    });
    setHiddenColumns(new Set(view.hiddenColumns));
  };

  const isSelected = (row: Row) => selectedRows.some((selected) => selected.id === row.id);
  const selectedOnPage = pageRows.filter(isSelected).length;
  const isAllSelected = pageRows.length > 0 && selectedOnPage === pageRows.length;
  const isIndeterminate = selectedOnPage > 0 && !isAllSelected;

  const handleSelectAll = (checked: boolean) => {
    const others = selectedRows.filter((selected) => !pageRows.some((row) => row.id === selected.id));
    setSelectedRows(checked ? [...others, ...pageRows] : others);
  };

  const handleSelectRow = (row: Row, checked: boolean) => {
    setSelectedRows((prev) => (checked ? [...prev, row] : prev.filter((selected) => selected.id !== row.id)));
  };

  return (
    <div className="w-full overflow-hidden rounded-lg bg-white">
      {bulkActions && selectedRows.length > 0 ? (
        <SelectionBar count={selectedRows.length} onClear={() => setSelectedRows([])}>
          {bulkActions(selectedRows)}
        </SelectionBar>
      ) : (
        <DataGridToolbar
          tools={tools}
          search={search}
          onSearch={(value) => setQuery({ search: value })}
          filterCount={countFilters(filters)}
          onClear={() => setQuery({ filters: {}, search: "" })}
          columns={columns}
          hiddenColumns={hiddenColumns}
          onToggleColumn={toggleColumnVisibility}
          rowHeight={rowHeight}
          onRowHeight={setRowHeight}
          saved={savedLayouts}
          view={currentView}
          standardView={standardView}
          onApply={applyView}
        />
      )}

      {/* No height of its own, so the rows stay where they are. */}
      <div className="relative">{server?.loading && <LoadingBar />}</div>
      <Table containerClassName={SCROLL_AREA}>
        <TableHeader className="sticky top-0 z-20">
          <TableRow>
            {bulkActions && (
              <TableHead className="w-12">
                <Checkbox
                  aria-label="Select all rows on this page"
                  checked={isIndeterminate ? "indeterminate" : isAllSelected}
                  onCheckedChange={(checked) => handleSelectAll(checked === true)}
                />
              </TableHead>
            )}
            {visibleColumns.map((column) => (
              <TableHead
                key={column.field}
                className={cn("whitespace-nowrap", stickyClasses(column.sticky, "bg-surface"))}
                style={{ width: column.width, minWidth: narrowestWidth(column) }}
                aria-sort={
                  sort?.field !== queryField(column) ? undefined : sort.direction === "asc" ? "ascending" : "descending"
                }
              >
                <div className="flex items-center justify-between group">
                  {column.sortable === false ? (
                    column.headerName
                  ) : (
                    <button
                      type="button"
                      title={`Sort by ${column.headerName}`}
                      className="flex items-center gap-1 transition-colors hover:text-primary"
                      onClick={() => toggleSort(queryField(column))}
                    >
                      {column.headerName}
                      {sort?.field === queryField(column) && <SortIcon className="h-4 w-4 text-primary" />}
                    </button>
                  )}

                  <DataGridColumnMenu
                    headerName={column.headerName}
                    sortable={column.sortable !== false}
                    filterable={column.filterable !== false}
                    selectedValues={filters[queryField(column)] ?? []}
                    loadOptions={() => loadFilterOptions(column)}
                    onFilterChange={(values) => setQuery({ filters: { ...filters, [queryField(column)]: values } })}
                    onSort={(direction) => setQuery({ sort: { field: queryField(column), direction } })}
                    onHide={() => toggleColumnVisibility(column.field)}
                  />
                </div>
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody className={server?.loading ? "opacity-60 transition-opacity" : "transition-opacity"}>
          {pageRows.map((row) => (
            <TableRow
              key={row.id}
              className={cn("group", onRowClick && "cursor-pointer")}
              data-state={isSelected(row) ? "selected" : undefined}
              onClick={(event) => !isOnControl(event) && onRowClick?.(row)}
            >
              {bulkActions && (
                <TableCell className={cn(rowHeight === "compact" && "py-1")}>
                  <Checkbox
                    aria-label="Select row"
                    checked={isSelected(row)}
                    onCheckedChange={(checked) => handleSelectRow(row, checked === true)}
                  />
                </TableCell>
              )}
              {visibleColumns.map((column) => (
                <TableCell
                  key={column.field}
                  className={cn(
                    "text-[13px]",
                    rowHeight === "compact" && "py-1",
                    narrowestWidth(column) && "max-w-0",
                    stickyClasses(
                      column.sticky,
                      "bg-white group-hover:bg-surface group-data-[state=selected]:bg-muted",
                    ),
                  )}
                >
                  <GridCell column={column} row={row} />
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {/* Outside the scrolling area, so it stays in view in wide tables. */}
      {pageRows.length === 0 && server?.loading && <TableRowsSkeleton label="Loading" rows={8} />}
      {pageRows.length === 0 && !server?.loading && (
        <EmptyState
          compact
          icon={SearchX}
          title="No matching records"
          description="Try another search or fewer filters."
        />
      )}

      <ListPagination
        page={currentPage}
        pageSize={pageSize}
        totalItems={totalItems}
        onPageChange={(page) => setQuery({ page })}
        onPageSizeChange={(size) => setQuery({ pageSize: size })}
        pageSizeOptions={PAGE_SIZES}
      />
    </div>
  );
};
