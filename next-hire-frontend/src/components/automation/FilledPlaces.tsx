import { Fact } from "@/components/shared/Facts";
import { ToneBadge } from "@/components/shared/StatusBadge";
import type { FilledPlace } from "@/services/templateService";

/** What another system gets, in the words that people wrote and without its technical signs. */
export const SentValues = ({ places = [] }: { places?: FilledPlace[] }) =>
  places
    .filter(({ value }) => value !== null)
    .map(({ name, value }) => (
      <Fact key={name} label={name} className="whitespace-pre-wrap">
        {value}
      </Fact>
    ));

/** Every detail of a template or mapping, and whether the record had it. */
export const FilledPlaces = ({ places }: { places: FilledPlace[] }) => {
  if (!places.length) return <p className="text-sm text-muted-foreground">It uses no details of the record.</p>;
  return (
    <ul className="divide-y text-sm">
      {places.map(({ name, value }) => (
        <li key={name} className="flex items-center gap-3 py-2 first:pt-0 last:pb-0">
          <div className="min-w-0 flex-1">
            <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">{name}</p>
            {value !== null && <p className="line-clamp-2 text-foreground [overflow-wrap:anywhere]">{value}</p>}
          </div>
          <ToneBadge tone={value === null ? "yellow" : "green"}>{value === null ? "Missing" : "Mapped"}</ToneBadge>
        </li>
      ))}
    </ul>
  );
};
