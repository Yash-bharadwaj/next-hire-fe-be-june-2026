import { useState } from "react";
import { ChevronLeft, ChevronRight, FileJson } from "lucide-react";
import { Field } from "@/components/shared/Field";
import { IconButton } from "@/components/shared/IconButton";
import { OptionSelect } from "@/components/shared/OptionSelect";
import { SectionCard } from "@/components/shared/SectionCard";
import { Button } from "@/components/ui/button";
import { formatCount } from "@/lib/format";
import { listName } from "@/lib/mappings";
import type { FetchPlan, TheirFile, Theirs } from "@/services/templateService";
import { FirstMessage } from "./FirstMessage";
import { SystemExample } from "./SystemExample";
import { TheirFileInput } from "./TheirFileInput";

/** The list a select can't hold, because it has no value for an empty text. */
const WHOLE = "whole";

const EXAMPLES = {
  import: '{ "position": { "name": "Java Developer" }, "contractType": "FT" }',
  mapping: '{ "employee": { "first_name": "Asha" } }',
};

const PLACES = [
  { value: "file" as const, label: "A file, or pasted text" },
  { value: "system" as const, label: "A connected system" },
  { value: "message" as const, label: "The first message it sends" },
];

/** Where an example came from. */
export type Origin = { from: "file" | "message" } | { from: "system"; plan: FetchPlan };

interface TheirDataCardProps {
  kind: "import" | "mapping";
  theirs?: Theirs;
  /** What was read just now. Left out for a mapping that was saved before. */
  file?: TheirFile;
  /** Which of the records is looked at, from 0. */
  index: number;
  onIndex: (index: number) => void;
  /** Reads a file. Gives back whether that worked. */
  onText: (text: string) => Promise<boolean>;
  onList: (list: string) => void;
  busy: boolean;
  /** Where the example came from, so that the records can go on coming from there. */
  onOrigin?: (origin: Origin) => void;
}

/** The other side's data: where it is added, and what was found in it. */
export const TheirDataCard = ({
  kind,
  theirs,
  file,
  index,
  onIndex,
  onText,
  onList,
  busy,
  onOrigin,
}: TheirDataCardProps) => {
  const [isReplacing, setIsReplacing] = useState(false);
  const [from, setFrom] = useState<(typeof PLACES)[number]["value"]>("file");
  const isImport = kind === "import";
  const handleText = async (text: string, origin: Origin = { from: "file" }) => {
    if (!(await onText(text))) return;
    setIsReplacing(false);
    onOrigin?.(origin);
  };
  const count = file?.records.length ?? 0;
  const isAdding = !theirs || isReplacing;
  return (
    <SectionCard
      title={isImport ? "Source data" : "Target data"}
      tone="purple"
      contentClassName="space-y-4"
      action={
        theirs && (
          <Button variant="outline" size="sm" onClick={() => setIsReplacing(!isReplacing)}>
            {isReplacing ? "Keep this one" : "Use another example"}
          </Button>
        )
      }
    >
      {isAdding && (
        <>
          <p className="text-sm text-muted-foreground">
            {isImport
              ? "Add an example of the data of the other organisation or website. Known fields are linked to the target for you."
              : "Add the JSON or schema that the other system expects, or write its field names yourself below."}
          </p>
          {isImport && (
            <Field label="Get an example from" className="sm:max-w-xs">
              <OptionSelect value={from} onChange={setFrom} options={PLACES} />
            </Field>
          )}
          {from === "file" && (
            <TheirFileInput
              busy={busy}
              buttonText="Read it"
              placeholder={EXAMPLES[kind]}
              onText={(text) => void handleText(text)}
            />
          )}
          {from === "system" && (
            <SystemExample busy={busy} onText={(text, plan) => void handleText(text, { from, plan })} />
          )}
          {from === "message" && <FirstMessage busy={busy} onText={(text) => void handleText(text, { from })} />}
        </>
      )}
      {theirs && !isReplacing && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3 text-sm">
          <p className="flex items-center gap-2 text-foreground">
            <FileJson className="size-4 shrink-0 text-purple-600" aria-hidden />
            {formatCount(theirs.fields.length, "field")}
            {file?.kind === "schema" && " in the schema"}
            {file?.kind === "example" && `, ${formatCount(file.count, "record")}`}
            {!!file?.left_out && `. ${file.left_out} can't be filled`}
          </p>
          {isImport && !!file?.lists.length && (
            <div className="flex items-center gap-2">
              <span className="text-muted-foreground">Records:</span>
              <div className="w-56">
                <OptionSelect
                  aria-label="Where the records are"
                  value={theirs.list || WHOLE}
                  disabled={busy}
                  onChange={(list) => onList(list === WHOLE ? "" : list)}
                  options={[
                    ...(file.lists.some(({ path }) => path === "[]") ? [] : [{ value: WHOLE, label: listName("") }]),
                    ...file.lists.map((list) => ({
                      value: list.path,
                      label: `${listName(list.path)} (${list.count})`,
                    })),
                  ]}
                />
              </div>
            </div>
          )}
          {isImport && count > 1 && (
            <div className="flex items-center gap-1">
              <IconButton
                label="Previous record"
                icon={ChevronLeft}
                disabled={index === 0}
                onClick={() => onIndex(index - 1)}
              />
              <span className="tabular-nums text-muted-foreground" aria-live="polite">
                Shows record {index + 1} of {file!.count}
              </span>
              <IconButton
                label="Next record"
                icon={ChevronRight}
                disabled={index >= count - 1}
                onClick={() => onIndex(index + 1)}
              />
            </div>
          )}
        </div>
      )}
    </SectionCard>
  );
};
