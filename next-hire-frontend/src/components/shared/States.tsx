import type { ReactNode } from "react";
import { AlertCircle, Inbox, Lock, RefreshCw, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { capitalize } from "@/lib/format";
import { cn } from "@/lib/utils";

interface StateProps {
  icon?: LucideIcon;
  title: ReactNode;
  description?: ReactNode;
  /** Usually one button that gets the person out of this state. */
  action?: ReactNode;
  /** For panels and columns, where the full size takes too much room. */
  compact?: boolean;
  className?: string;
}

const State = ({
  icon: Icon,
  iconClassName,
  title,
  description,
  action,
  compact,
  className,
}: StateProps & { iconClassName: string }) => (
  <div
    className={cn(
      "flex flex-col items-center justify-center text-center",
      compact ? "px-3 py-6" : "px-4 py-12",
      className,
    )}
  >
    {Icon && <Icon aria-hidden className={cn(compact ? "mb-2 h-7 w-7" : "mb-3 h-10 w-10", iconClassName)} />}
    <p className={compact ? "text-sm text-muted-foreground" : "text-base font-medium text-foreground"}>{title}</p>
    {description && (
      <p className={cn("mt-1 max-w-md text-muted-foreground", compact ? "text-xs" : "text-sm")}>{description}</p>
    )}
    {action && <div className={cn("flex flex-wrap justify-center gap-2", compact ? "mt-3" : "mt-4")}>{action}</div>}
  </div>
);

/** Nothing to show yet, or nothing that matches the filters. */
export const EmptyState = ({ icon = Inbox, ...props }: StateProps) => (
  <State icon={icon} iconClassName="text-muted-foreground/70" {...props} />
);

interface ErrorStateProps extends Omit<StateProps, "title" | "description" | "icon"> {
  title?: ReactNode;
  message?: ReactNode;
  onRetry?: () => void;
}

/** Something could not be loaded or found. Offers to try again where that can help. */
export const ErrorState = ({ title = "Something went wrong", message, onRetry, action, ...props }: ErrorStateProps) => (
  <div role="alert">
    <State
      icon={AlertCircle}
      iconClassName="text-red-500"
      title={title}
      description={message}
      action={
        action ??
        (onRetry && (
          <Button variant="outline" size="sm" onClick={onRetry}>
            <RefreshCw />
            Try Again
          </Button>
        ))
      }
      {...props}
    />
  </div>
);

/** The page exists, but not for this person's role. */
export const AccessDenied = ({ message, action }: { message?: ReactNode; action?: ReactNode }) => (
  <State
    icon={Lock}
    iconClassName="text-muted-foreground/70"
    title="You don't have access to this page"
    description={message}
    action={action}
    className="min-h-[50vh]"
  />
);

interface RecordErrorProps {
  /** What the page shows, e.g. "job". */
  what: string;
  error?: string | null;
  errorStatus?: number;
  onRetry?: () => void;
  action?: ReactNode;
}

/** Instead of a record's page: it isn't theirs, it doesn't exist, or it couldn't be loaded. */
export const RecordError = ({ what, error, errorStatus, onRetry, action }: RecordErrorProps) => {
  if (errorStatus === 403) {
    return (
      <State
        icon={Lock}
        iconClassName="text-muted-foreground/70"
        title={`You don't have access to this ${what}`}
        description="It belongs to someone else. Ask them if you need to work on it."
        action={action}
      />
    );
  }
  if (error && errorStatus !== 404) {
    return <ErrorState title={`Couldn't load this ${what}`} message={error} onRetry={onRetry} action={action} />;
  }
  return (
    <ErrorState
      title={`${capitalize(what)} not found`}
      message="It may have been deleted, or the link is wrong."
      action={action}
    />
  );
};
