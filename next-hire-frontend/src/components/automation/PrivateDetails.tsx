import { CheckField } from "@/components/shared/CheckField";
import type { FieldInfo } from "@/lib/automations";

interface PrivateDetailsProps {
  /** Everything that comes along with the record. Only the private ones are shown. */
  fields: FieldInfo[];
  /** The paths of those that may go along. */
  include: string[];
  onChange: (include: string[]) => void;
  /** What happens to all other details. */
  others: string;
}

/** The personal and pay details that stay here unless someone ticks them. */
export const PrivateDetails = ({ fields, include, onChange, others }: PrivateDetailsProps) => {
  const privateFields = fields.filter(({ isPrivate }) => isPrivate);
  if (!privateFields.length) return null;
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium text-foreground/80">Private Details</legend>
      <p className="text-xs text-muted-foreground">Left out unless you tick them. {others}</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {privateFields.map(({ path, fullLabel }) => (
          <CheckField
            key={path}
            label={fullLabel}
            checked={include.includes(path)}
            onChange={(isOn) => onChange(isOn ? [...include, path] : include.filter((other) => other !== path))}
          />
        ))}
      </div>
    </fieldset>
  );
};
