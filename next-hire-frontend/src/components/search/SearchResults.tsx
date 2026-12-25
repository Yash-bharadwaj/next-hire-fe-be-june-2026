import type { ReactNode } from "react";
import { RotateCcw, Search, SearchX, SlidersHorizontal, type LucideIcon } from "lucide-react";
import { EmptyState, ErrorState } from "@/components/shared/States";
import { CardListSkeleton } from "@/components/Skeletons";
import type { SearchRequest } from "@/components/search/searchFilters";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ListPagination } from "@/components/ui/list-pagination";

interface SearchResultsProps {
  icon: LucideIcon;
  title: ReactNode;
  /** Beside the title, such as a score filter. */
  action?: ReactNode;
  /** null before the first search. */
  kind: SearchRequest<unknown>["kind"] | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  found: number;
  /** Before the first search. */
  start: { title: string; description: string };
  /** When a search finds nothing. */
  nothing: { title: string; description: string };
  hasFilters: boolean;
  onClearFilters: () => void;
  onOpenFilters: () => void;
  pagination?: { currentPage: number; itemsPerPage: number; totalItems: number };
  onPageChange: (page: number) => void;
  children: ReactNode;
}

/** The bottom of a search page: the results, or why there are none. */
export const SearchResults = ({
  icon: Icon,
  title,
  action,
  kind,
  loading,
  error,
  onRetry,
  found,
  start,
  nothing,
  hasFilters,
  onClearFilters,
  onOpenFilters,
  pagination,
  onPageChange,
  children,
}: SearchResultsProps) => {
  const renderNothing = () => {
    if (kind === "ai") {
      return (
        <EmptyState
          icon={SearchX}
          title={nothing.title}
          description="Try rephrasing your description, or use the filters for precise criteria."
          action={
            <Button variant="outline" onClick={onOpenFilters}>
              <SlidersHorizontal />
              Open filters
            </Button>
          }
        />
      );
    }
    if (kind === "filters" && hasFilters) {
      return (
        <EmptyState
          icon={SearchX}
          title={nothing.title}
          description="Try widening or removing some of your filters."
          action={
            <Button variant="outline" onClick={onClearFilters}>
              <RotateCcw />
              Clear filters
            </Button>
          }
        />
      );
    }
    return <EmptyState icon={SearchX} title={nothing.title} description={nothing.description} />;
  };

  const renderContent = () => {
    if (loading) return <CardListSkeleton label="Searching" />;
    if (error) return <ErrorState message={error} onRetry={onRetry} />;
    if (!kind) return <EmptyState icon={Search} title={start.title} description={start.description} />;
    if (found === 0) return renderNothing();
    return (
      <div className="space-y-4">
        {children}
        {pagination && (
          <ListPagination
            page={pagination.currentPage}
            pageSize={pagination.itemsPerPage}
            totalItems={pagination.totalItems}
            onPageChange={onPageChange}
          />
        )}
      </div>
    );
  };

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle className="flex items-center gap-2">
            <Icon className="size-5 shrink-0 text-muted-foreground" />
            <span>{title}</span>
          </CardTitle>
          {!loading && !error && action}
        </div>
      </CardHeader>
      <CardContent>{renderContent()}</CardContent>
    </Card>
  );
};
