import { Banner } from "@/components/shared/Banner";
import { CheckField } from "@/components/shared/CheckField";
import { Field } from "@/components/shared/Field";
import { OptionSelect } from "@/components/shared/OptionSelect";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/contexts/AuthContext";
import { useTeamMembers } from "@/hooks/useTeamMembers";
import { peopleOptions, toOptions, type FieldInfo } from "@/lib/automations";
import type {
  Action,
  Catalogue,
  CatalogueEvent,
  Connection,
  DocumentAction,
  EmailAction,
  NoticeAction,
  TaskAction,
} from "@/services/automationService";
import type { Template } from "@/services/templateService";
import { AmountInput } from "./AmountInput";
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
  return (
    <>
      {!catalogue.can_send_email && (
        <Banner tone="warning" title="Emails are not set up on this server">
          <p>You can save this, but nothing is sent until the app has an email account.</p>
        </Banner>
      )}
      <PersonField {...props} label="To" onChange={(next) => onChange({ ...action, to: next.to })} />
      <TemplateSelect
        label="Email"
        kind="email"
        value={action.template_id}
        onChange={(template_id) =>
          onChange({ ...action, template_id, ...(template_id && { title: undefined, text: undefined }) })
        }
        templates={templates}
        event={event}
        noneLabel="Write it here"
        hint="Answers go to your own email address."
      />
      {!action.template_id && (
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
        noneLabel="No attachment"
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
        <Field label="Due after (days)" hint="0 is the same day.">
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

interface ActionFieldsProps extends PartProps<Action> {
  connections: Connection[];
  /** The details of answers that the automation already keeps. */
  takenKeys: string[];
  onConnectionAdded: () => void;
}

/** Everything about one action: what it does, for whom, and when. */
export const ActionFields = ({ action, connections, takenKeys, onConnectionAdded, ...shared }: ActionFieldsProps) => {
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
      {action.kind === "email" && <EmailFields {...shared} action={action} />}
      {action.kind === "task" && <TaskFields {...shared} action={action} />}
      {action.kind === "notice" && <NoticeFields {...shared} action={action} />}
      {action.kind === "document" && <DocumentFields {...shared} action={action} />}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t pt-4">
        <CheckField
          label="Wait first"
          checked={!!action.wait}
          onChange={(isOn) => onChange({ ...action, wait: isOn ? { amount: 1, unit: "days" } : undefined })}
        />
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
            label="Ask me before it is done"
            checked={!!action.approve}
            onChange={(isOn) => onChange({ ...action, approve: isOn || undefined })}
          />
        )}
      </div>
    </div>
  );
};
