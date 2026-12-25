import { Spinner } from "@/components/ui/spinner";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, EyeOff, Filter, MoreVertical, X } from "lucide-react";
import type { FilterOption } from "@/hooks/useServerTable";

interface DataGridColumnMenuProps {
  headerName: string;
  sortable: boolean;
  filterable: boolean;
  selectedValues: string[];
  loadOptions: () => Promise<FilterOption[]>;
  onFilterChange: (values: string[]) => void;
  onSort: (direction: "asc" | "desc") => void;
  onHide: () => void;
}

/** The three-dot menu on a table column: sort, filter by value, hide. */
export const DataGridColumnMenu = ({
  headerName,
  sortable,
  filterable,
  selectedValues,
  loadOptions,
  onFilterChange,
  onSort,
  onHide,
}: DataGridColumnMenuProps) => {
  // Choosing a filter swaps the menu's content instead of opening a submenu:
  // a submenu closes when the column changes width and moves from under the pointer.
  const [showFilter, setShowFilter] = useState(false);
  const [options, setOptions] = useState<FilterOption[] | null>(null);
  const [failed, setFailed] = useState(false);

  const openFilter = async () => {
    setShowFilter(true);
    setFailed(false);
    try {
      setOptions(await loadOptions());
    } catch {
      setFailed(true);
    }
  };

  const toggleValue = (value: string) =>
    onFilterChange(
      selectedValues.includes(value)
        ? selectedValues.filter((selected) => selected !== value)
        : [...selectedValues, value],
    );

  return (
    <DropdownMenu onOpenChange={(open) => open && setShowFilter(false)}>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          aria-label={`${headerName} column options`}
          className={`h-6 w-6 p-0 transition-opacity hover:bg-gray-200 focus-visible:opacity-100 data-[state=open]:opacity-100 ${
            selectedValues.length > 0 ? "text-primary" : "opacity-0 group-hover:opacity-100"
          }`}
        >
          {selectedValues.length > 0 ? <Filter className="w-3.5 h-3.5" /> : <MoreVertical className="w-4 h-4" />}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className={`${showFilter ? "w-56" : "w-48"}`}>
        {showFilter ? (
          <>
            <DropdownMenuItem
              className="text-xs font-medium"
              onSelect={(event) => {
                event.preventDefault();
                setShowFilter(false);
              }}
            >
              <ChevronLeft className="w-4 h-4" />
              Filter {headerName}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <div className="max-h-60 overflow-y-auto">
              {failed ? (
                <p className="p-2 text-xs text-red-600">Couldn't load the values. Try again.</p>
              ) : options === null ? (
                <p className="flex items-center gap-2 p-2 text-xs text-muted-foreground">
                  <Spinner className="size-3 text-primary" />
                  Loading...
                </p>
              ) : options.length === 0 ? (
                <p className="p-2 text-xs text-muted-foreground">No values to filter by</p>
              ) : (
                options.map((option) => (
                  <DropdownMenuCheckboxItem
                    key={option.value}
                    checked={selectedValues.includes(option.value)}
                    onCheckedChange={() => toggleValue(option.value)}
                    // Keep the menu open so several values can be picked.
                    onSelect={(event) => event.preventDefault()}
                    className="text-xs"
                  >
                    <span className="truncate">{option.label}</span>
                  </DropdownMenuCheckboxItem>
                ))
              )}
            </div>
            {selectedValues.length > 0 && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => onFilterChange([])} className="text-xs">
                  <X className="w-4 h-4" />
                  Clear Filter
                </DropdownMenuItem>
              </>
            )}
          </>
        ) : (
          <>
            {sortable && (
              <>
                <DropdownMenuItem onClick={() => onSort("asc")} className="text-xs">
                  <ChevronUp className="w-4 h-4" />
                  Sort Ascending
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => onSort("desc")} className="text-xs">
                  <ChevronDown className="w-4 h-4" />
                  Sort Descending
                </DropdownMenuItem>
                <DropdownMenuSeparator />
              </>
            )}
            {filterable && (
              <>
                <DropdownMenuItem
                  className="text-xs"
                  onSelect={(event) => {
                    event.preventDefault();
                    openFilter();
                  }}
                >
                  <Filter className="w-4 h-4" />
                  Filter
                  {selectedValues.length > 0 && (
                    <Badge variant="secondary" className="ml-2 h-4 px-1 text-xs">
                      {selectedValues.length}
                    </Badge>
                  )}
                  <ChevronRight className="w-4 h-4 ml-auto" />
                </DropdownMenuItem>
                <DropdownMenuSeparator />
              </>
            )}
            <DropdownMenuItem onClick={onHide} className="text-xs">
              <EyeOff className="w-4 h-4" />
              Hide Column
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
