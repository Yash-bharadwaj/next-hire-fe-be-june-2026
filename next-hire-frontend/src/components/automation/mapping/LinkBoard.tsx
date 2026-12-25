import { useMemo, useRef, useState } from "react";
import { Plus } from "lucide-react";
import { SectionCard } from "@/components/shared/SectionCard";
import { ToneBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import {
  isFilled,
  pathsIn,
  placeFor,
  sourceFields,
  targetFields,
  withField,
  withoutField,
  type TargetField,
} from "@/lib/mappings";
import type { Catalogue } from "@/services/automationService";
import type { MappedField, TemplateInput } from "@/services/templateService";
import { LinkLines, type Link, type LinkState } from "./LinkLines";
import { SourceList } from "./SourceList";
import { isWrong, TargetRow, type Result } from "./TargetRow";

/** Adds a name of the receiver, for when there is no file that has it. */
const NameInput = ({ taken, onAdd }: { taken: string[]; onAdd: (name: string) => void }) => {
  const [name, setName] = useState("");
  const written = name.trim();
  const isTaken = taken.includes(written);
  return (
    <form
      className="flex items-start gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (!written || isTaken) return;
        onAdd(written);
        setName("");
      }}
    >
      <div className="min-w-0 flex-1 space-y-1">
        <Input
          aria-label="Name of another field"
          value={name}
          onChange={({ target }) => setName(target.value)}
          maxLength={120}
          placeholder="employee.first_name"
          spellCheck={false}
        />
        <p className="text-xs text-muted-foreground">
          {isTaken ? "This name is there already" : "A dot puts a field inside another"}
        </p>
      </div>
      <Button type="submit" variant="outline" disabled={!written || isTaken}>
        <Plus />
        Add field
      </Button>
    </form>
  );
};

const stateOf = (result?: Result): LinkState => {
  if (!result) return "good";
  if (isWrong(result)) return "wrong";
  return result.value === null ? "empty" : "good";
};

interface LinkBoardProps {
  template: TemplateInput;
  catalogue: Catalogue;
  /** What the sources hold in the record that is looked at. */
  examples: Record<string, string>;
  /** What comes out, by the name of the field. */
  results: Map<string, Result>;
  isFetching: boolean;
  onChange: (fields: MappedField[]) => void;
}

/** Both sides next to each other, with a line for every link. On a phone only the target, which can do it all. */
export const LinkBoard = ({ template, catalogue, examples, results, isFetching, onChange }: LinkBoardProps) => {
  const area = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [picked, setPicked] = useState<string>();
  const [pointed, setPointed] = useState<string>();
  const isImport = template.kind === "import";
  const fields = useMemo(() => template.content.fields ?? [], [template.content.fields]);
  const sources = useMemo(() => sourceFields(catalogue, template), [catalogue, template]);
  const targets = targetFields(catalogue, template);
  const links = useMemo(
    (): Link[] =>
      fields.flatMap(({ name, text }) =>
        [...new Set(pathsIn(text))].map((from) => ({ from, to: name, state: stateOf(results.get(name)) })),
      ),
    [fields, results],
  );
  const pickedField = sources.find(({ path }) => path === picked);
  const linkedCount = targets.filter(({ name }) => fields.some((field) => field.name === name && isFilled(field)));

  const link = (target: TargetField) => {
    if (!picked) return;
    onChange(withField(fields, target.name, { text: placeFor(picked) }));
    setPicked(undefined);
  };

  return (
    <div
      ref={area}
      className="relative grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-x-20"
      onKeyDown={({ key }) => key === "Escape" && setPicked(undefined)}
    >
      <SectionCard
        title={isImport ? "Their fields" : "Your details"}
        tone="blue"
        className="hidden min-w-0 lg:sticky lg:top-4 lg:block"
        contentClassName="space-y-3"
      >
        <p className="text-sm text-muted-foreground">
          {picked
            ? "Now choose where it goes on the right."
            : "Click a field and then where it goes, or drag it there."}
        </p>
        <SourceList
          ref={list}
          fields={sources}
          examples={examples}
          linked={new Set(links.map(({ from }) => from))}
          picked={picked}
          onPick={setPicked}
          onPoint={setPointed}
        />
      </SectionCard>
      <SectionCard
        title={isImport ? "Your fields" : "Their fields"}
        className="min-w-0"
        action={
          <div className="flex items-center gap-2">
            {isFetching && <Spinner className="text-primary" />}
            <ToneBadge tone="blue">
              {linkedCount.length} of {targets.length} linked
            </ToneBadge>
          </div>
        }
        contentClassName="space-y-3"
      >
        <ul className="space-y-2">
          {targets.map((target) => (
            <TargetRow
              key={target.name}
              target={target}
              field={fields.find(({ name }) => name === target.name)}
              result={results.get(target.name)}
              sources={sources}
              changes={catalogue.choices.changes}
              isImport={isImport}
              examples={examples}
              picked={pickedField?.fullLabel}
              isActive={pointed === target.name || links.some(({ from, to }) => from === pointed && to === target.name)}
              onPoint={setPointed}
              onLinkPicked={() => link(target)}
              onChange={(changes) => onChange(withField(fields, target.name, changes))}
              onRemove={() => onChange(withoutField(fields, target.name))}
            />
          ))}
        </ul>
        {!isImport && (
          <NameInput taken={targets.map(({ name }) => name)} onAdd={(name) => onChange(withField(fields, name, {}))} />
        )}
      </SectionCard>
      <LinkLines area={area} list={list} links={links} active={picked ?? pointed} />
    </div>
  );
};
