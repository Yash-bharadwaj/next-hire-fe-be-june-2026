import { cn } from "@/lib/utils";

interface SpinnerProps {
  /** Sets the size and colour. */
  className?: string;
  /** Read out by screen readers. Leave out when text beside it already says what happens. */
  label?: string;
}

/** The circular loader: a quiet ring with a bright arc that goes round. */
export const Spinner = ({ className, label }: SpinnerProps) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={3}
    className={cn("size-4 shrink-0 animate-spin", className)}
    {...(label ? { role: "status", "aria-label": label } : { "aria-hidden": true })}
  >
    <circle cx="12" cy="12" r="9.5" className="opacity-20" />
    <path d="M12 2.5a9.5 9.5 0 0 1 9.5 9.5" strokeLinecap="round" />
  </svg>
);

/** A thin moving line, for content that stays in view while newer content loads. */
export const LoadingBar = ({ label = "Loading" }: { label?: string }) => (
  <div role="status" aria-label={label} className="absolute inset-x-0 top-0 z-30 h-0.5 overflow-hidden bg-primary/10">
    <div className="h-full w-1/3 animate-loading-bar rounded-full bg-primary" />
  </div>
);

/** The whole screen, while the app starts. index.html shows the same picture before the app is there. */
export const AppLoader = () => (
  <div role="status" className="flex min-h-screen items-center justify-center bg-surface">
    <span className="sr-only">Loading</span>
    <div className="relative flex size-16 items-center justify-center">
      <Spinner className="absolute inset-0 size-16 text-primary [stroke-width:1.5]" />
      <span aria-hidden className="font-roboto-slab text-sm font-bold text-primary">
        TNH
      </span>
    </div>
  </div>
);
