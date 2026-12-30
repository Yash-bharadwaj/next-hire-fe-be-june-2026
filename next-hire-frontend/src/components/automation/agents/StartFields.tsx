import { CheckField } from "@/components/shared/CheckField";
import { Field } from "@/components/shared/Field";
import { OptionSelect } from "@/components/shared/OptionSelect";
import { findEvent, startsFor, withStart } from "@/lib/automations";
import type { Catalogue } from "@/services/automationService";
import type { AgentTrigger, TemplateContent } from "@/services/templateService";
import { TimingFields } from "../TimingFields";
import { startHint } from "./agentLook";

const BY_HAND = "by-hand";

interface StartFieldsProps {
  catalogue: Catalogue;
  /** The kind of record that the agent reads. Empty until it is chosen. */
  module: string;
  content: TemplateContent;
  /** Null: only when somebody presses Run. */
  trigger: AgentTrigger | null;
  onChange: (trigger: AgentTrigger | null) => void;
}

/** When an AI agent runs: by itself when something happens, or only when somebody asks it to. */
export const StartFields = ({ catalogue, module, content, trigger, onChange }: StartFieldsProps) => {
  const event = trigger ? findEvent(catalogue, trigger.event_type) : undefined;
  return (
    <div className="space-y-4">
      <Field
        label="When It Runs"
        hint={
          module
            ? startHint(catalogue, module, trigger, content)
            : "Select the context first, and you can choose what starts it."
        }
      >
        <OptionSelect
          value={module && (trigger?.event_type ?? BY_HAND)}
          onChange={(next) => onChange(next === BY_HAND ? null : withStart(catalogue, trigger, next))}
          options={[
            ...startsFor(catalogue, module).map(({ type, label }) => ({ value: type, label })),
            { value: BY_HAND, label: content.shown_in ? "Only When I Open What's New" : "Only When I Press Run" },
          ]}
          placeholder="Choose what starts it"
          disabled={!module}
        />
      </Field>
      {trigger?.timing && event?.time && (
        <TimingFields
          time={event.time}
          timing={trigger.timing}
          allUnits={catalogue.choices.units}
          onChange={(timing) => onChange({ ...trigger, timing })}
        />
      )}
      {trigger && (
        <CheckField
          label="Tell me each time it has an answer"
          checked={trigger.tell_me}
          onChange={(tell_me) => onChange({ ...trigger, tell_me })}
        />
      )}
    </div>
  );
};
