/** What to do in the other system, in order. */
export const StepList = ({ steps }: { steps: string[] }) => (
  <ol className="space-y-2 rounded-md border bg-muted/30 p-3">
    {steps.map((step, index) => (
      <li key={step} className="flex gap-3 text-sm">
        <span
          aria-hidden
          className="flex size-5 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground"
        >
          {index + 1}
        </span>
        <span className="min-w-0 [overflow-wrap:anywhere]">{step}</span>
      </li>
    ))}
  </ol>
);
