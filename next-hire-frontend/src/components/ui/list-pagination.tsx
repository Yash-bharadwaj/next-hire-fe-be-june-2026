import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

interface ListPaginationProps {
  page: number;
  pageSize: number;
  totalItems: number;
  onPageChange: (page: number) => void;
  /** Leave out to hide the "Rows per page" choice. */
  onPageSizeChange?: (pageSize: number) => void;
  pageSizeOptions?: number[];
  className?: string;
}

const PAGES_AROUND_CURRENT = 2;

// First page, last page, and a few around the current one, with gaps between.
const getPageNumbers = (page: number, totalPages: number): (number | "gap")[] => {
  const numbers: (number | "gap")[] = [];
  for (let n = 1; n <= totalPages; n++) {
    if (n === 1 || n === totalPages || Math.abs(n - page) <= PAGES_AROUND_CURRENT) numbers.push(n);
    else if (numbers[numbers.length - 1] !== "gap") numbers.push("gap");
  }
  return numbers;
};

/** The bar under a list: rows per page, "1–25 of 300", and page buttons. */
export const ListPagination = ({
  page,
  pageSize,
  totalItems,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions = [10, 25, 50, 100],
  className = "border-t border-border p-3",
}: ListPaginationProps) => {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const firstItem = totalItems === 0 ? 0 : (page - 1) * pageSize + 1;
  const lastItem = Math.min(page * pageSize, totalItems);

  const stepButton = (label: string, target: number, disabled: boolean) => (
    <Button
      variant="outline"
      size="sm"
      onClick={() => onPageChange(target)}
      disabled={disabled}
      className="h-8 px-2 text-xs"
    >
      {label}
    </Button>
  );

  return (
    <div className={`flex flex-wrap items-center justify-between gap-3 ${className}`}>
      <div className="flex items-center space-x-6">
        {onPageSizeChange && (
          <div className="flex items-center space-x-2">
            <span className="text-xs text-foreground/80">Rows per page:</span>
            <Select value={pageSize.toString()} onValueChange={(value) => onPageSizeChange(Number(value))}>
              <SelectTrigger className="h-8 w-[4.5rem] text-xs" aria-label="Rows per page">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {pageSizeOptions.map((size) => (
                  <SelectItem key={size} value={size.toString()} className="text-xs">
                    {size}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
        <p className="text-xs text-foreground/80">
          {firstItem}–{lastItem} of {totalItems}
        </p>
      </div>

      {totalPages > 1 && (
        <nav aria-label="Pages" className="flex flex-wrap items-center gap-1">
          {stepButton("First", 1, page === 1)}
          {stepButton("Previous", page - 1, page === 1)}
          {getPageNumbers(page, totalPages).map((number, index) =>
            number === "gap" ? (
              <span key={`gap-${index}`} className="px-2 text-muted-foreground text-xs">
                …
              </span>
            ) : (
              <Button
                key={number}
                variant={page === number ? "default" : "outline"}
                size="sm"
                onClick={() => onPageChange(number)}
                aria-current={page === number ? "page" : undefined}
                className="h-8 px-3 text-xs"
              >
                {number}
              </Button>
            ),
          )}
          {stepButton("Next", page + 1, page === totalPages)}
          {stepButton("Last", totalPages, page === totalPages)}
        </nav>
      )}
    </div>
  );
};
