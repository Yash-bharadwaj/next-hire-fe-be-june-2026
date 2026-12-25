import { Component, Suspense, type ErrorInfo, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/shared/States";
import { DetailSkeleton, PageSkeleton } from "@/components/Skeletons";

class ErrorBoundary extends Component<{ children: ReactNode; path: string }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Page failed to show:", error, info.componentStack);
  }

  componentDidUpdate(previous: { path: string }) {
    if (this.state.failed && previous.path !== this.props.path) this.setState({ failed: false });
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <ErrorState
        title="This page couldn't be shown"
        message="Check your connection, then try again."
        action={<Button onClick={() => window.location.reload()}>Reload Page</Button>}
        className="min-h-[60vh]"
      />
    );
  }
}

/** The page of one record, such as /dashboard/jobs/123, but not a form such as /dashboard/jobs/new. */
const RECORD_PAGE =
  /^\/dashboard\/(jobs|candidates|submissions|interviews|placements|business-partners)\/(?!new$)[^/]+$/;

interface PageBoundaryProps {
  children: ReactNode;
  fallback?: ReactNode;
  keep?: boolean;
}

/**
 * Shows a placeholder while a page's code downloads, and a message instead of
 * a blank screen if the page fails. Moving to another page starts afresh,
 * except for what `keep` surrounds: the menu and header stay as they are.
 */
export const PageBoundary = ({ children, fallback, keep }: PageBoundaryProps) => {
  const { pathname } = useLocation();
  return (
    <ErrorBoundary key={keep ? undefined : pathname} path={pathname}>
      <Suspense fallback={fallback ?? (RECORD_PAGE.test(pathname) ? <DetailSkeleton /> : <PageSkeleton />)}>
        {children}
      </Suspense>
    </ErrorBoundary>
  );
};
