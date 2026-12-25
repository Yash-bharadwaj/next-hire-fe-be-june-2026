import { cn } from "@/lib/utils";

interface CodeBoxProps {
  label: string;
  className?: string;
  children: string;
}

/** Data as it is sent, for whoever runs the other system. */
export const CodeBox = ({ label, className, children }: CodeBoxProps) => (
  <div className="space-y-1">
    <p className="text-xs font-medium text-muted-foreground">{label}</p>
    <pre
      tabIndex={0}
      aria-label={label}
      className={cn(
        "max-h-72 overflow-auto whitespace-pre-wrap rounded-md border bg-surface p-3 text-xs [overflow-wrap:anywhere]",
        className,
      )}
    >
      {children}
    </pre>
  </div>
);
