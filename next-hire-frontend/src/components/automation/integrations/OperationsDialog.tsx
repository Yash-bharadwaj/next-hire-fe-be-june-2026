import { useMemo, useState } from "react";
import { CheckField } from "@/components/shared/CheckField";
import { FormDialog } from "@/components/shared/FormDialog";
import { SearchInput } from "@/components/shared/SearchInput";
import { EmptyState } from "@/components/shared/States";
import { ToneBadge } from "@/components/shared/StatusBadge";
import { formatCount } from "@/lib/format";
import type { SystemDescription } from "@/lib/openapi";
import type { Operation } from "@/services/connectionTypes";

/** The most that one integration can have. The server checks it too. */
const MOST = 30;
/** Some systems can do more than a thousand things. */
const SHOWN_AT_ONCE = 100;

interface OperationsDialogProps {
  description: SystemDescription;
  /** What the integration has already. */
  known: Operation[];
  onChoose: (operations: Operation[]) => void;
  onClose: () => void;
}

/** Chooses from everything that a system can do, as its API file says. */
export const OperationsDialog = ({ description, known, onChoose, onClose }: OperationsDialogProps) => {
  const { name, operations, leftOut } = description;
  const [search, setSearch] = useState("");
  const [chosen, setChosen] = useState<Operation[]>([]);

  const found = useMemo(() => {
    const words = search.toLowerCase().split(/\s+/).filter(Boolean);
    return operations.filter((one) => {
      const text = `${one.name} ${one.group} ${one.method} ${one.path}`.toLowerCase();
      return words.every((word) => text.includes(word));
    });
  }, [operations, search]);
  const isHere = ({ method, path }: Operation) => known.some((one) => one.method === method && one.path === path);
  const isFull = known.length + chosen.length >= MOST;

  return (
    <FormDialog
      size="lg"
      title={name ? `Actions in ${name}` : "Available Actions"}
      description={`Choose what you want to use. You can add more later, up to ${MOST} for one integration.`}
      confirmText={chosen.length ? `Add ${formatCount(chosen.length, "action")}` : "Add"}
      disabled={!chosen.length}
      onConfirm={() => onChoose(chosen)}
      onClose={onClose}
    >
      <SearchInput value={search} onChange={setSearch} placeholder="Search, such as create employee" />
      {found.length ? (
        <ul className="max-h-[45vh] divide-y overflow-y-auto rounded-lg border" aria-label="Actions">
          {found.slice(0, SHOWN_AT_ONCE).map((one) => {
            const isChosen = chosen.includes(one);
            return (
              <li key={`${one.method} ${one.path}`} className="flex items-start justify-between gap-3 px-3 py-2.5">
                <div className="min-w-0">
                  <CheckField
                    label={one.name}
                    checked={isChosen || isHere(one)}
                    disabled={isHere(one) || (isFull && !isChosen)}
                    onChange={(isOn) => setChosen(isOn ? [...chosen, one] : chosen.filter((other) => other !== one))}
                  />
                  <p className="break-all pl-6 text-xs text-muted-foreground">{one.path}</p>
                </div>
                <ToneBadge tone="gray">{one.method}</ToneBadge>
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState compact title="Nothing found" description="Try another word." />
      )}
      <p className="text-xs text-muted-foreground" role="status">
        {found.length > SHOWN_AT_ONCE
          ? `The first ${SHOWN_AT_ONCE} of ${found.length}. Search to find the others.`
          : `${formatCount(found.length, "action")}.`}
        {leftOut > 0 && ` ${leftOut} more can't be used yet, such as those that send files.`}
      </p>
    </FormDialog>
  );
};
