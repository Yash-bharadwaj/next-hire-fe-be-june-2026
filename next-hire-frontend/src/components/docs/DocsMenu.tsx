import { Link } from "react-router-dom";
import { DOCS_PATH, PARTS } from "@/config/docs";
import { cn } from "@/lib/utils";

interface DocsMenuProps {
  /** The id of the step that is being read. */
  current?: string;
  onChoose?: () => void;
}

/** All steps on one page, one line each. */
export const DocsMenu = ({ current, onChoose }: DocsMenuProps) => (
  <nav aria-label="Steps" className="space-y-6 text-sm">
    {PARTS.map(({ title, steps }) => (
      <div key={title}>
        <p className="mb-1.5 px-3 font-semibold text-foreground">{title}</p>
        <ul>
          {steps.map((step) => (
            <li key={step.id}>
              <Link
                to={{ pathname: DOCS_PATH, hash: `#${step.id}` }}
                onClick={onChoose}
                aria-current={step.id === current ? "location" : undefined}
                className={cn(
                  "block truncate rounded-md px-3 py-1.5",
                  step.id === current
                    ? "bg-green-50 font-medium text-green-700"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {step.title}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    ))}
  </nav>
);
