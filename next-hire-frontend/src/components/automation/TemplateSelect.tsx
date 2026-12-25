import { Field } from "@/components/shared/Field";
import { OptionSelect } from "@/components/shared/OptionSelect";
import { Button } from "@/components/ui/button";
import { fittingTemplates, templateUrls } from "@/lib/automations";
import type { CatalogueEvent } from "@/services/automationService";
import type { Template, TemplateKind } from "@/services/templateService";

const NONE = "none";

interface TemplateSelectProps {
  label: string;
  kind: TemplateKind;
  value?: string;
  onChange: (id: string | undefined) => void;
  templates: Template[];
  /** Only templates that this event can fill are offered. */
  event?: CatalogueEvent;
  /** The choice of no template. Left out when one is needed. */
  noneLabel?: string;
  hint?: string;
}

/** Chooses one of the person's templates, or opens a new tab to make one. */
export const TemplateSelect = ({
  label,
  kind,
  value,
  onChange,
  templates,
  event,
  noneLabel,
  hint,
}: TemplateSelectProps) => {
  const fitting = fittingTemplates(templates, kind, event);
  const isKnown = fitting.some(({ id }) => id === value);
  // The page of the agents has ready-made ones to begin with.
  const makeNew = kind === "agent" ? templateUrls.list(kind) : templateUrls.create(kind);
  return (
    <Field
      label={label}
      required={!noneLabel}
      hint={hint}
      labelAction={
        <Button asChild variant="link" size="sm" className="h-auto p-0 leading-none">
          {/* In a new tab, so that what is being written here stays. */}
          <a href={isKnown ? templateUrls.edit(kind, value!) : makeNew} target="_blank" rel="noopener">
            {isKnown ? "Open" : "Create One"}
          </a>
        </Button>
      }
    >
      <OptionSelect
        value={isKnown ? value! : !value && noneLabel ? NONE : ""}
        onChange={(next) => onChange(next === NONE ? undefined : next)}
        options={[
          ...(noneLabel ? [{ value: NONE, label: noneLabel }] : []),
          ...fitting.map(({ id, name }) => ({ value: id, label: name })),
        ]}
        disabled={!noneLabel && !fitting.length}
        placeholder={fitting.length ? "Choose one" : "There is none for this trigger yet"}
      />
    </Field>
  );
};
