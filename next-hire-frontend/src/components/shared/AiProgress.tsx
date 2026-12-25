import { useEffect, useState } from "react";
import { Sparkles } from "lucide-react";
import { Progress } from "@/components/ui/progress";

const STEP_SECONDS = 3;

interface AiProgressProps {
  /** What happens, in order. The last one stays until the work is done. */
  steps: string[];
  note?: string;
}

/** Shown while AI reads something. Appears when mounted, so mount it only while it works. */
export const AiProgress = ({ steps, note = "This usually takes a few seconds." }: AiProgressProps) => {
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => setSeconds((value) => value + 1), 1000);
    return () => clearInterval(timer);
  }, []);

  const step = steps[Math.min(Math.floor(seconds / STEP_SECONDS), steps.length - 1)];
  // The real progress isn't known: slow down on the way and never claim to be done.
  const progress = 92 * (1 - Math.exp(-(seconds + 1) / 8));

  return (
    <div role="status" className="space-y-2 rounded-lg border bg-surface p-3">
      <p className="flex items-center gap-2 text-sm font-medium text-foreground/80">
        <Sparkles className="size-4 animate-pulse text-primary" />
        {step}
      </p>
      <Progress value={progress} className="h-2" aria-label="Progress" />
      <p className="text-xs text-muted-foreground">{note}</p>
    </div>
  );
};
