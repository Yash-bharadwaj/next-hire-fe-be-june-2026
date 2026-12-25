import { toastWithUndo } from "@/lib/toastWithUndo";
import { useState } from "react";
import { Bookmark, Check, ChevronDown, Star, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { IconButton } from "@/components/shared/IconButton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { sameView, type SavedLayout, type TableView } from "@/lib/tableLayouts";
import { cn } from "@/lib/utils";
import type { useSavedLayouts } from "@/hooks/useSavedLayouts";

const describeLayout = ({ filters, hiddenColumns, search }: SavedLayout) => {
  const filterCount = Object.values(filters).flat().length;
  const parts = [
    filterCount > 0 && `${filterCount} filter${filterCount === 1 ? "" : "s"}`,
    hiddenColumns.length > 0 && `${hiddenColumns.length} hidden`,
    search && `"${search}"`,
  ].filter(Boolean);
  return parts.join(", ") || "All rows and columns";
};

interface LayoutRowProps {
  name: string;
  description: string;
  active: boolean;
  onOpen: () => void;
  children?: React.ReactNode;
}

const LayoutRow = ({ name, description, active, onOpen, children }: LayoutRowProps) => (
  <li className="flex items-center gap-0.5">
    <button
      type="button"
      onClick={onOpen}
      aria-current={active || undefined}
      className="flex min-w-0 flex-1 items-center gap-2 rounded px-2 py-1.5 text-left hover:bg-muted"
    >
      <Check className={cn("size-4 shrink-0 text-primary", !active && "invisible")} />
      <span className="min-w-0">
        <span className="block truncate text-sm font-medium text-foreground">{name}</span>
        <span className="block truncate text-xs text-muted-foreground">{description}</span>
      </span>
    </button>
    {children}
  </li>
);

export interface TableLayoutsMenuProps {
  saved: ReturnType<typeof useSavedLayouts>;
  /** How the table looks now. */
  view: TableView;
  /** How the table looks without a layout. */
  standardView: TableView;
  onApply: (view: TableView) => void;
}

/** Saves how the table looks now, and brings back earlier ones. */
export const TableLayoutsMenu = ({ saved, view, standardView, onApply }: TableLayoutsMenuProps) => {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const { active, layouts, defaultId } = saved;
  const changed = !sameView(view, active ?? standardView);

  const openLayout = (layout: SavedLayout | null) => {
    onApply(layout ?? standardView);
    saved.select(layout?.id ?? null);
    setOpen(false);
  };

  const save = (layoutName: string, message: string) => {
    const kept = saved.save(layoutName, view);
    setName("");
    setOpen(false);
    if (kept) toast.success(message);
    else {
      toast.error("Layout not kept", {
        description: "Your browser blocked storage, so it lasts only until you leave the page",
      });
    }
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="max-w-52">
          <Bookmark />
          <span className="truncate">{active?.name ?? "Layouts"}</span>
          {active && changed && (
            <span className="size-1.5 shrink-0 rounded-full bg-amber-500" role="img" aria-label="Changed since saved" />
          )}
          <ChevronDown />
        </Button>
      </PopoverTrigger>
      <PopoverContent aria-label="Layouts" className="w-80 p-0" align="end">
        <ul aria-label="Layouts" className="max-h-60 overflow-y-auto border-b p-1">
          <LayoutRow
            name="Standard"
            description="The table as it comes"
            active={!active}
            onOpen={() => openLayout(null)}
          />
          {layouts.map((layout) => (
            <LayoutRow
              key={layout.id}
              name={layout.name}
              description={layout.id === defaultId ? `Default · ${describeLayout(layout)}` : describeLayout(layout)}
              active={layout.id === active?.id}
              onOpen={() => openLayout(layout)}
            >
              <IconButton
                label={layout.id === defaultId ? "Stop opening by default" : "Open by default"}
                icon={Star}
                iconClassName={layout.id === defaultId ? "fill-current text-amber-500" : undefined}
                size="icon-xs"
                aria-pressed={layout.id === defaultId}
                onClick={() => saved.toggleDefault(layout.id)}
              />
              <IconButton
                label={`Delete ${layout.name}`}
                icon={Trash2}
                danger
                size="icon-xs"
                onClick={() => toastWithUndo(`Layout "${layout.name}" deleted`, saved.remove(layout.id))}
              />
            </LayoutRow>
          ))}
        </ul>
        {active && changed && (
          <div className="border-b p-3">
            <Button
              size="sm"
              variant="outline"
              className="w-full"
              onClick={() => save(active.name, `Layout "${active.name}" updated`)}
            >
              <span className="truncate">Update "{active.name}"</span>
            </Button>
          </div>
        )}
        <form
          className="space-y-2 p-3"
          onSubmit={(event) => {
            event.preventDefault();
            const layoutName = name.trim();
            if (layoutName) save(layoutName, `Layout "${layoutName}" saved`);
          }}
        >
          <p className="text-xs text-muted-foreground">
            Save the current search, filters, sorting, columns and page size.
          </p>
          <div className="flex gap-2">
            <Input
              aria-label="Layout name"
              placeholder="New layout name"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
            <Button type="submit" disabled={!name.trim()}>
              {active ? "Save as new" : "Save"}
            </Button>
          </div>
        </form>
      </PopoverContent>
    </Popover>
  );
};
