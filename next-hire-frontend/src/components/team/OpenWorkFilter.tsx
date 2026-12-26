import { RemovableChip } from "@/components/shared/RemovableChip";
import { usePeople } from "@/hooks/useTeam";

/** The filter that a number on someone's page leads to. It is in the address, for `useUrlFilters`. */
export const NO_OPEN_WORK = { open_work_of: "" };

interface OpenWorkChipProps {
  /** Whose open work the list shows. Empty: everybody's work. */
  personId: string;
  onRemove: () => void;
}

/** Says whose open work a list shows, and takes the filter away. */
export const OpenWorkChip = ({ personId, onRemove }: OpenWorkChipProps) => {
  const people = usePeople(!!personId).data ?? [];
  if (!personId) return null;
  const name = people.find(({ id }) => id === personId)?.name;
  return <RemovableChip label={name ? `Open Work of ${name}` : "Open Work of One Person"} onRemove={onRemove} />;
};
