import { Banner } from "@/components/shared/Banner";
import { CheckField } from "@/components/shared/CheckField";
import { Field } from "@/components/shared/Field";
import { OptionSelect } from "@/components/shared/OptionSelect";
import { ToneBadge } from "@/components/shared/StatusBadge";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/contexts/AuthContext";
import { useTeamMembers } from "@/hooks/useTeamMembers";
import { useAutomations } from "@/hooks/useAutomations";
import {
  canHappenTogether,
  changeableBy,
  choiceLabel,
  fieldLabel,
  peopleOptions,
  toOptions,
  withAgent,
  type FieldInfo,
} from "@/lib/automations";
import type {
  Action,
  AgentAction,
  Catalogue,
  CatalogueEvent,
  ChangeAction,
  Connection,
  DocumentAction,
  EmailAction,
  NoticeAction,
  TaskAction,
} from "@/services/automationService";
import type { Template } from "@/services/templateService";
import { AiIsOff } from "./AiIsOff";
import { AmountInput } from "./AmountInput";
import { CallFields } from "./CallFields";
import { DetailText } from "./DetailText";
import { TemplateSelect } from "./TemplateSelect";
import { WebhookFields } from "./WebhookFields";

interface PartProps<Kind extends Action> {
  action: Kind;
  event?: CatalogueEvent;
  catalogue: Catalogue;
  templates: Template[];
  /** The details that its texts can hold. */
  fields: FieldInfo[];
  onChange: (action: Kind) => void;
}

const PersonField = ({
  label,
  action,
  event,
  onChange,
}: PartProps<EmailAction | TaskAction | NoticeAction> & { label: string }) => {
  const team = useTeamMembers();
  const { user } = useAuth();
  return (
    <Field label={label} required>
      <OptionSelect
        value={action.to}
        onChange={(to) => onChange({ ...action, to })}
        options={peopleOptions(action.kind, event, team, user?.id)}
      />
    </Field>
  );
};

const EmailFields = (props: PartProps<EmailAction>) => {
  const { action, event, catalogue, templates, fields, onChange } = props;
  // A new email has neither a template nor a text, until the person chooses.
  const isCustom = !action.template_id && action.title !== undefined;
  return (
    <>
      {!catalogue.can_send_email && (
        <Banner tone="warning" title="Emails are not set up on this server">
          <p>You can save this, but nothing is sent until the app has an email account.</p>
        </Banner>
      )}
      <PersonField {...props} label="To" onChange={(next) => onChange({ ...action, to: next.to })} />
      <TemplateSelect
        label="Email Template"
        kind="email"
        value={action.template_id}
        isOpen={!isCustom && !action.template_id}
        onChange={(template_id) =>
          onChange({ ...action, template_id, title: template_id ? undefined : "", text: template_id ? undefined : "" })
        }
        templates={templates}
        event={event}
        noneLabel="Write It Here"
        hint="Your templates from Communication Manager. Answers go to your own email address."
      />
      {isCustom && (
        <>
          <DetailText
            label="Subject"
            required
            value={action.title ?? ""}
            onChange={(title) => onChange({ ...action, title })}
            fields={fields}
            maxLength={200}
          />
          <DetailText
            label="Text"
            required
            rows={8}
            value={action.text ?? ""}
            onChange={(text) => onChange({ ...action, text })}
            fields={fields}
            maxLength={5000}
          />
        </>
      )}
      <TemplateSelect
        label="Attachment"
        kind="document"
        value={action.attachment_id}
        onChange={(attachment_id) => onChange({ ...action, attachment_id })}
        templates={templates}
        event={event}
        noneLabel="No Attachment"
        hint={action.attachment_id ? "It is filled in and sent along as a PDF." : undefined}
      />
      {action.to === "candidate" && (
        <CheckField
          label="Send it at night too. Otherwise it waits until 8 in the morning."
          checked={!!action.at_night}
          onChange={(isOn) => onChange({ ...action, at_night: isOn || undefined })}
        />
      )}
    </>
  );
};

const TaskFields = (props: PartProps<TaskAction>) => {
  const { action, catalogue, fields, onChange } = props;
  return (
    <>
      <DetailText
        label="Task"
        required
        value={action.title}
        onChange={(title) => onChange({ ...action, title })}
        fields={fields}
        maxLength={200}
        placeholder="What has to be done"
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <PersonField {...props} label="For" onChange={(next) => onChange({ ...action, to: next.to })} />
        <Field label="Priority">
          <OptionSelect
            value={action.priority}
            onChange={(priority) => onChange({ ...action, priority })}
            options={toOptions(catalogue.choices.priorities)}
          />
        </Field>
        <Field label="Remind In (Days)" hint="The task is created at once. 0 is due today, 1 tomorrow.">
          <Input
            type="number"
            min={0}
            max={365}
            value={action.due_in_days ?? ""}
            onChange={({ target }) =>
              onChange({ ...action, due_in_days: target.value === "" ? undefined : target.valueAsNumber })
            }
            placeholder="No due date"
          />
        </Field>
      </div>
      <DetailText
        label="Description"
        rows={3}
        value={action.text ?? ""}
        onChange={(text) => onChange({ ...action, text })}
        fields={fields}
        maxLength={2000}
      />
    </>
  );
};

const NoticeFields = (props: PartProps<NoticeAction>) => {
  const { action, fields, onChange } = props;
  return (
    <>
      <PersonField {...props} label="Who" onChange={(next) => onChange({ ...action, to: next.to })} />
      <DetailText
        label="Message"
        required
        value={action.title}
        onChange={(title) => onChange({ ...action, title })}
        fields={fields}
        maxLength={300}
        hint="Shows under the bell, with a link to the record."
      />
    </>
  );
};

const DocumentFields = ({ action, event, templates, onChange }: PartProps<DocumentAction>) => (
  <TemplateSelect
    label="Document"
    kind="document"
    value={action.template_id}
    onChange={(template_id) => onChange({ ...action, template_id: template_id ?? "" })}
    templates={templates}
    event={event}
    hint="You find the finished document in the activity, to read, print or download."
  />
);

const AgentFields = ({
  action,
  event,
  catalogue,
  templates,
  fields,
  takenKeys,
  isLast,
  onChange,
}: PartProps<AgentAction> & { takenKeys: string[]; isLast: boolean }) => {
  const own = action.keep.map(({ key }) => key);
  const others = takenKeys.filter((key) => !own.includes(key));
  const fromBefore = fields.filter(({ path }) => path.startsWith("answer.")).map(({ label }) => label || "…");
  const choose = (id?: string) =>
    onChange(
      withAgent(
        action,
        templates.find((one) => one.id === id),
        others,
      ),
    );
  return (
    <>
      {!catalogue.can_use_ai && <AiIsOff />}
      <TemplateSelect
        label="Agent"
        kind="agent"
        value={action.agent_id}
        onChange={choose}
        templates={templates}
        event={event}
        hint={
          fromBefore.length
            ? `It reads the record, and what the actions before it found out: ${fromBefore.join(", ")}.`
            : undefined
        }
      />
      {action.agent_id && isLast && (
        <Banner title="Where its answer goes">
          <p>To the page of the record, under AI Agents. The settings of the agent say in which section.</p>
        </Banner>
      )}
      {action.keep.length > 0 && !isLast && (
        <div className="space-y-1 text-sm">
          <p className="text-muted-foreground">
            The actions below wait for its answers, and can use them under "Insert a detail":
          </p>
          <div className="flex flex-wrap gap-1">
            {action.keep.map(({ key, label }) => (
              <ToneBadge key={key} tone="purple">
                {label}
              </ToneBadge>
            ))}
          </div>
        </div>
      )}
    </>
  );
};

const ChangeFields = ({ action, event, catalogue, onChange }: PartProps<ChangeAction>) => {
  const choices = changeableBy(catalogue, event);
  const chosen = choices.find(({ field }) => field === action.field);
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="What" required>
          <OptionSelect
            value={chosen ? action.field : ""}
            onChange={(field) => onChange({ ...action, field, value: "", approve: undefined })}
            options={choices.map(({ field }) => ({ value: field, label: fieldLabel(catalogue, field) }))}
            placeholder="Choose what has to change"
          />
        </Field>
        <Field label="New Value" required>
          <OptionSelect
            value={action.value}
            onChange={(value) =>
              onChange({ ...action, value, approve: chosen?.final.includes(value) || action.approve })
            }
            options={(chosen?.options ?? []).map((value) => ({ value, label: choiceLabel(action.field, value) }))}
            disabled={!chosen}
            placeholder="Choose the new value"
          />
        </Field>
      </div>
      {chosen?.final.includes(action.value) && !action.approve && (
        <Banner tone="warning" title="Nobody can take this back">
          <p>Turn on "Ask me before it is done", so that you see each one first.</p>
        </Banner>
      )}
    </>
  );
};

/** Says so when the candidate would get two emails about the same thing. */
const DoubleEmail = ({
  event,
  events,
  automationId,
}: {
  event?: CatalogueEvent;
  events: CatalogueEvent[];
  automationId?: string;
}) => {
  const { data: automations = [] } = useAutomations();
  const other = automations?.find(
    ({ id, is_active, event_type, actions }) =>
      id !== automationId &&
      is_active &&
      canHappenTogether(
        event,
        events.find(({ type }) => type === event_type),
      ) &&
      actions.some((action) => action.kind === "email" && action.to === "candidate"),
  );
  if (!event?.alreadyEmailed && !other) return null;
  return (
    <Banner tone="warning" title="The candidate would get two emails">
      {event?.alreadyEmailed && <p>{event.alreadyEmailed}</p>}
      {other && <p>Your event "{other.name}" can run at the same moment and also emails the candidate.</p>}
    </Banner>
  );
};

interface ActionFieldsProps extends PartProps<Action> {
  connections: Connection[];
  /** The details of answers that the automation already keeps. */
  takenKeys: string[];
  onConnectionAdded: () => void;
  /** It tells a candidate what an AI wrote, so it can't go out unread. */
  asksFirst: boolean;
  /** No action comes after it. */
  isLast: boolean;
  /** The automation it belongs to, once that is saved. */
  automationId?: string;
}

/** Everything about one action: what it does, for whom, and when. */
export const ActionFields = ({
  action,
  connections,
  takenKeys,
  onConnectionAdded,
  automationId,
  asksFirst,
  isLast,
  ...shared
}: ActionFieldsProps) => {
  const { catalogue, event, templates, fields, onChange } = shared;
  return (
    <div className="space-y-4">
      {action.kind === "webhook" && (
        <WebhookFields
          action={action}
          connections={connections}
          fields={fields}
          event={event}
          templates={templates}
          takenKeys={takenKeys}
          onChange={onChange}
          onConnectionAdded={onConnectionAdded}
        />
      )}
      {action.kind === "call" && (
        <CallFields
          action={action}
          connections={connections}
          fields={fields}
          event={event}
          takenKeys={takenKeys}
          onChange={onChange}
        />
      )}
      {action.kind === "email" && action.to === "candidate" && (
        <DoubleEmail event={event} events={catalogue.events} automationId={automationId} />
      )}
      {action.kind === "change" && <ChangeFields {...shared} action={action} />}
      {action.kind === "email" && <EmailFields {...shared} action={action} />}
      {action.kind === "task" && <TaskFields {...shared} action={action} />}
      {action.kind === "notice" && <NoticeFields {...shared} action={action} />}
      {action.kind === "agent" && <AgentFields {...shared} action={action} takenKeys={takenKeys} isLast={isLast} />}
      {action.kind === "document" && <DocumentFields {...shared} action={action} />}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t pt-4">
        {/* A task is created at once, and has a day on which it is due. */}
        {action.kind !== "task" && (
          <CheckField
            label="Wait First"
            checked={!!action.wait}
            onChange={(isOn) => onChange({ ...action, wait: isOn ? { amount: 1, unit: "days" } : undefined })}
          />
        )}
        {action.wait && (
          <div className="w-56">
            <AmountInput
              value={action.wait}
              onChange={(wait) => onChange({ ...action, wait })}
              units={catalogue.choices.units}
            />
          </div>
        )}
        {action.kind !== "document" && (
          <CheckField
            label={asksFirst ? "You read it before it goes out, because an AI wrote it" : "Ask me before it is done"}
            checked={asksFirst || !!action.approve}
            disabled={asksFirst}
            onChange={(isOn) => onChange({ ...action, approve: isOn || undefined })}
          />
        )}
      </div>
    </div>
  );
};
