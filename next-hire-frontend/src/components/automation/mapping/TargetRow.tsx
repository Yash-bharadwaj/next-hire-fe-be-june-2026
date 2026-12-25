import { useState } from "react";
import { ChevronDown, Settings2, X } from "lucide-react";
import { IconButton } from "@/components/shared/IconButton";
import { ToneBadge } from "@/components/shared/StatusBadge";
import { Combobox } from "@/components/ui/combobox";
import { toShownText, type FieldInfo } from "@/lib/automations";
import { isFilled, pathsIn, placeFor, type TargetField } from "@/lib/mappings";
import type { Tone } from "@/lib/status";
import { cn } from "@/lib/utils";
import type { Choice } from "@/services/automationService";
import type { MappedField } from "@/services/templateService";
import { FieldSettings } from "./FieldSettings";
import { TARGET_POINT } from "./LinkLines";

/** What the record that is looked at has under a field. Left out while it isn't known. */
export interface Result {
  value: string | null;
  problem?: string;
  /** Nothing is there, though it is needed. */
  is_missing?: boolean;
}

export const isWrong = ({ problem, is_missing }: Result) => !!problem && !is_missing;

const badgeOf = (target: TargetField, field: MappedField | undefined, result?: Result): [Tone, string] | undefined => {
  if (!field) return target.isRequired ? ["yellow", "Needed"] : undefined;
  if (!result) return undefined;
  if (isWrong(result)) return ["red", "Wrong"];
  return result.value === null ? ["yellow", "Missing"] : ["green", "Mapped"];
};

interface TargetRowProps {
  target: TargetField;
  /** What goes into it. Left out while nothing does. */
  field?: MappedField;
  result?: Result;
  sources: FieldInfo[];
  changes: Choice[];
  isImport: boolean;
  /** What the sources hold in the record that is looked at. */
  examples: Record<string, string>;
  /** The source that is being linked, by its name. */
  picked?: string;
  /** The person points at one end of its lines. */
  isActive: boolean;
  onPoint: (name: string | undefined) => void;
  onLinkPicked: () => void;
  onChange: (changes: Partial<MappedField>) => void;
  onRemove: () => void;
}

/** One field that gets a value: what goes there, and what comes out of it. */
export const TargetRow = ({
  target,
  field,
  result,
  sources,
  changes,
  isImport,
  examples,
  picked,
  isActive,
  onPoint,
  onLinkPicked,
  onChange,
  onRemove,
}: TargetRowProps) => {
  const [isOpen, setIsOpen] = useState(false);
  const { name, label, isRequired, hint, usual } = target;
  const filled = field && isFilled(field) ? field : undefined;
  const text = filled?.text ?? "";
  const only = sources.find(({ path }) => text.trim() === placeFor(path));
  const always = target.options?.find(({ value }) => value === filled?.otherwise)?.label ?? filled?.otherwise;
  const badge = badgeOf(target, filled, result);
  const isLinked = pathsIn(text).length > 0;
  return (
    <li
      onMouseEnter={() => onPoint(name)}
      onMouseLeave={() => onPoint(undefined)}
      onDragOver={(event) => picked && event.preventDefault()}
      onDrop={(event) => {
        event.preventDefault();
        if (picked) onLinkPicked();
      }}
      className={cn(
        "relative rounded-lg border bg-card p-3 transition-colors",
        picked ? "border-dashed border-primary/60 hover:bg-primary/5" : isActive && "border-primary/60",
      )}
    >
      <span
        {...{ [TARGET_POINT]: name }}
        className={cn(
          "absolute -left-1.5 top-5 hidden size-2.5 rounded-full border-2 lg:block",
          isLinked ? "border-primary bg-primary" : "border-input bg-card",
        )}
      />
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)_auto]">
        <p className="text-sm font-medium text-foreground [overflow-wrap:anywhere]">
          {label}
          {isRequired && (
            <span className="ml-0.5 text-red-500">
              <span aria-hidden>*</span>
              <span className="sr-only"> (needed)</span>
            </span>
          )}
        </p>
        {picked ? (
          <button
            type="button"
            onClick={onLinkPicked}
            className="order-last col-span-2 min-h-9 truncate sm:order-none sm:col-span-1 rounded-md border border-dashed border-primary bg-primary/5 px-3 text-left text-sm text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Link {picked}
          </button>
        ) : (
          <Combobox
            className="order-last col-span-2 h-9 min-w-0 sm:order-none sm:col-span-1"
            aria-label={`What goes into ${label}`}
            options={sources.map(({ path, fullLabel }) => ({ value: path, label: fullLabel }))}
            value={only?.path ?? (filled ? "own" : undefined)}
            selectedLabel={toShownText(text, sources).replace(/}{/g, " + ").replace(/[{}]/g, "") || `Always ${always}`}
            onChange={(path) => onChange({ text: placeFor(path) })}
            placeholder="Not linked"
            searchPlaceholder="Search fields..."
          />
        )}
        <div className="flex items-center justify-end">
          <IconButton label="Take the link away" icon={X} disabled={!field} onClick={onRemove} />
          <IconButton
            label={isOpen ? "Close settings" : "Settings"}
            icon={isOpen ? ChevronDown : Settings2}
            aria-expanded={isOpen}
            onClick={() => setIsOpen(!isOpen)}
          />
        </div>
      </div>
      {(badge || (!filled && (usual || hint))) && (
        <div className="mt-2 flex items-start gap-2 text-sm">
          {badge && (
            <ToneBadge tone={badge[0]} className="shrink-0">
              {badge[1]}
            </ToneBadge>
          )}
          <div className="min-w-0 flex-1 pt-0.5">
            {filled && result?.value && (
              <p className="line-clamp-2 text-foreground [overflow-wrap:anywhere]">{result.value}</p>
            )}
            {filled && result?.problem && (
              <p className="text-xs text-red-600 [overflow-wrap:anywhere]">{result.problem}</p>
            )}
            {!filled && (usual || hint) && (
              <p className="text-xs text-muted-foreground">{hint ?? `When left empty: ${usual}`}</p>
            )}
          </div>
        </div>
      )}
      {isOpen && (
        <div className="mt-3">
          <FieldSettings
            field={field ?? { name, text: "" }}
            target={target}
            sources={sources}
            changes={changes}
            isImport={isImport}
            examples={examples}
            onChange={onChange}
          />
        </div>
      )}
    </li>
  );
};
