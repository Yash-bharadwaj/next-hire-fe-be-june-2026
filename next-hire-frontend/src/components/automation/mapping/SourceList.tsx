import { forwardRef, useState } from "react";
import { SearchInput } from "@/components/shared/SearchInput";
import { EmptyState } from "@/components/shared/States";
import type { FieldInfo } from "@/lib/automations";
import { cn } from "@/lib/utils";
import { SOURCE_POINT } from "./LinkLines";

const MANY_FIELDS = 12;

interface SourceListProps {
  fields: FieldInfo[];
  /** What each field holds in the record that is looked at. */
  examples: Record<string, string>;
  /** The fields that go somewhere. */
  linked: Set<string>;
  /** The field that is being linked. */
  picked?: string;
  onPick: (path: string | undefined) => void;
  onPoint: (path: string | undefined) => void;
}

/** "office.city" with the part that counts standing out. */
const PathName = ({ name }: { name: string }) => {
  const start = name.lastIndexOf(".") + 1;
  return (
    <>
      <span className="text-muted-foreground">{name.slice(0, start)}</span>
      {name.slice(start)}
    </>
  );
};

/** Every field that values can come from. One is linked by choosing it and then where it goes, or by dragging it there. */
export const SourceList = forwardRef<HTMLDivElement, SourceListProps>(
  ({ fields, examples, linked, picked, onPick, onPoint }, ref) => {
    const [search, setSearch] = useState("");
    const term = search.trim().toLowerCase();
    const shown = fields.filter(({ path, fullLabel }) =>
      [fullLabel, examples[path] ?? ""].some((text) => text.toLowerCase().includes(term)),
    );
    return (
      <div className="space-y-3">
        {fields.length > MANY_FIELDS && (
          <SearchInput value={search} onChange={setSearch} placeholder="Search fields..." />
        )}
        <div ref={ref} className="relative -mx-2 max-h-[calc(100vh-18rem)] min-h-40 overflow-y-auto px-2">
          {shown.length === 0 && <EmptyState compact title="No field matches this" />}
          <ul className="space-y-1">
            {shown.map(({ path, fullLabel }) => {
              const isLinked = linked.has(path);
              return (
                <li key={path}>
                  <button
                    type="button"
                    draggable
                    aria-pressed={picked === path}
                    onClick={() => onPick(picked === path ? undefined : path)}
                    onDragStart={(event) => {
                      event.dataTransfer.setData("text/plain", fullLabel);
                      onPick(path);
                    }}
                    onDragEnd={() => onPick(undefined)}
                    onMouseEnter={() => onPoint(path)}
                    onMouseLeave={() => onPoint(undefined)}
                    className={cn(
                      "flex w-full cursor-grab items-center gap-3 rounded-md border bg-card px-3 py-2 text-left transition-colors hover:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      picked === path && "border-primary bg-primary/5 ring-1 ring-primary",
                    )}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium text-foreground [overflow-wrap:anywhere]">
                        <PathName name={fullLabel} />
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">{examples[path] || "Empty"}</span>
                    </span>
                    <span
                      {...{ [SOURCE_POINT]: path }}
                      className={cn(
                        "size-2.5 shrink-0 rounded-full border-2",
                        isLinked ? "border-primary bg-primary" : "border-input",
                      )}
                    />
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    );
  },
);
SourceList.displayName = "SourceList";
