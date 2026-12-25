import type { ReactNode } from "react";
import { Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";

interface AiPanelProps {
  title: ReactNode;
  description?: ReactNode;
  /** Shown at the right of the title: a button or a score. */
  action?: ReactNode;
  children?: ReactNode;
  className?: string;
}

/** The purple box around everything that AI wrote or scored. */
export const AiPanel = ({ title, description, action, children, className }: AiPanelProps) => (
  <section
    className={cn(
      "space-y-3 rounded-lg border border-purple-200 bg-gradient-to-r from-purple-50 to-indigo-50 p-4",
      className,
    )}
  >
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0">
        <p className="flex items-center gap-2 font-semibold text-purple-900">
          <Sparkles className="size-4 shrink-0 text-purple-600" />
          {title}
        </p>
        {description && <p className="mt-0.5 text-sm text-purple-700">{description}</p>}
      </div>
      {action}
    </div>
    {children}
  </section>
);
