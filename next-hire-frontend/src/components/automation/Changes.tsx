import { findField, valueText } from "@/lib/automations";
import type { Catalogue, RecordedChanges } from "@/services/automationService";

interface ChangesProps {
  catalogue: Catalogue;
  /** What the changed record is, such as "job". */
  module?: string;
  changes: RecordedChanges;
}

/** "Status: Active → Closed", for each detail that changed. */
export const Changes = ({ catalogue, module, changes }: ChangesProps) => (
  <ul className="space-y-1 text-sm text-muted-foreground">
    {Object.entries(changes).map(([name, { from, to }]) => {
      const field = findField(catalogue, `${module}.${name}`);
      return (
        <li key={name}>
          {field?.label ?? name}: {valueText(from, field)} → {valueText(to, field)}
        </li>
      );
    })}
  </ul>
);
