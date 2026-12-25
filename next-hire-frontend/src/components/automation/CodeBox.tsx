/** Data as it is sent, for whoever runs the other system. */
export const CodeBox = ({ label, children }: { label: string; children: string }) => (
  <div className="space-y-1">
    <p className="text-xs font-medium text-muted-foreground">{label}</p>
    <pre
      tabIndex={0}
      aria-label={label}
      className="max-h-72 overflow-auto whitespace-pre-wrap rounded-md border bg-surface p-3 text-xs [overflow-wrap:anywhere]"
    >
      {children}
    </pre>
  </div>
);
