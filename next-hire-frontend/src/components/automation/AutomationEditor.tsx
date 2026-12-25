import { useState, type ReactNode } from "react";
import { Plus, Send, Trash2 } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Field } from "@/components/shared/Field";
import { IconButton } from "@/components/shared/IconButton";
import { OptionSelect } from "@/components/shared/OptionSelect";
import { PageHeader } from "@/components/shared/PageHeader";
import { SectionCard } from "@/components/shared/SectionCard";
import { RecordError } from "@/components/shared/States";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { FormSkeleton } from "@/components/Skeletons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAction } from "@/hooks/useAction";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useCatalogue, useConnections } from "@/hooks/useAutomations";
import {
  automationParts,
  automationUrls,
  eventFields,
  eventText,
  findEvent,
  findGap,
  withEvent,
} from "@/lib/automations";
import {
  automationService,
  type Automation,
  type AutomationInput,
  type AutomationRunDetail,
  type Catalogue,
  type Condition,
  type Connection,
  type WebhookAction,
} from "@/services/automationService";
import { AutomationSentence } from "./AutomationSentence";
import { ConditionRow } from "./ConditionRow";
import { EventDialog } from "./EventDialog";
import { RunOutcome } from "./RunOutcome";
import { RunPath } from "./RunPath";
import { WebhookFields } from "./WebhookFields";

const MAX_CONDITIONS = 10;
const MAX_ACTIONS = 5;
const NEW_ACTION: WebhookAction = { kind: "webhook", connection_id: "", include: [] };

const replaceAt = <T,>(list: T[], index: number, entry: T) => list.map((old, i) => (i === index ? entry : old));
const removeAt = <T,>(list: T[], index: number) => list.filter((_, i) => i !== index);

const PartTitle = ({ word, children }: { word: string; children: ReactNode }) => (
  <span className="flex items-center gap-2">
    <span className="rounded-md bg-primary px-2 py-0.5 text-sm text-primary-foreground">{word}</span>
    {children}
  </span>
);

interface AutomationFormProps {
  /** Left out for a new one. */
  automation?: Automation;
  /** The event a new one starts with. */
  startEvent?: string;
  catalogue: Catalogue;
  connections: Connection[];
  onCatalogueChanged: () => Promise<void>;
  onConnectionsChanged: () => void;
}

const AutomationForm = ({
  automation,
  startEvent = "",
  catalogue,
  connections,
  onCatalogueChanged,
  onConnectionsChanged,
}: AutomationFormProps) => {
  const navigate = useNavigate();
  const [form, setForm] = useState<AutomationInput>(() => ({
    name: automation?.name ?? "",
    event_type: automation?.event_type ?? startEvent,
    match: automation?.match ?? "all",
    conditions: automation?.conditions ?? [],
    actions: automation?.actions ?? [NEW_ACTION],
    is_active: automation?.is_active ?? false,
  }));
  // A test saves first, so a new automation can exist before this page is left.
  const [savedId, setSavedId] = useState(automation?.id);
  const [module, setModule] = useState(findEvent(catalogue, form.event_type)?.module ?? "");
  const [addingEvent, setAddingEvent] = useState(false);
  const [testRun, setTestRun] = useState<AutomationRunDetail>();
  const saving = useAction();
  const testing = useAction();

  const change = (changes: Partial<AutomationInput>) => setForm((known) => ({ ...known, ...changes }));
  const setConditions = (conditions: Condition[]) => change({ conditions });
  const setActions = (actions: WebhookAction[]) => change({ actions });

  const event = findEvent(catalogue, form.event_type);
  const fields = eventFields(catalogue, event);
  const { receivers } = automationParts(catalogue, connections, form);
  const suggestedName = event ? `${event.label}${receivers ? ` → ${receivers}` : ""}`.slice(0, 120) : "";

  const store = async (is_active: boolean) => {
    const input = { ...form, is_active, name: form.name.trim() || suggestedName };
    const saved = savedId ? await automationService.update(savedId, input) : await automationService.create(input);
    setSavedId(saved.id);
    change({ name: saved.name, is_active });
    return saved;
  };

  const isComplete = () => {
    const gap = findGap(catalogue, form);
    if (gap) toast.error(gap);
    return !gap;
  };

  const handleSave = async (is_active: boolean) => {
    if (!isComplete()) return;
    const saved = await saving.run(() => store(is_active), {
      success: is_active ? "Saved, and turned on" : "Saved. It is turned off.",
      failure: "Couldn't save the automation",
    });
    if (saved) navigate(automationUrls.list);
  };

  const handleTest = async () => {
    if (!isComplete()) return;
    setTestRun(undefined);
    const run = await testing.run(async () => automationService.test((await store(form.is_active)).id), {
      success: "Saved and tested",
      failure: "Couldn't send a test",
    });
    if (run) setTestRun(run);
  };

  const isBusy = saving.busy || testing.busy;

  return (
    <div className="space-y-4">
      <PageHeader
        title={automation ? "Edit automation" : "New automation"}
        description="Choose what starts it, when it applies, and where the webhook goes"
        badges={savedId && <StatusBadge kind="setup" value={form.is_active ? "active" : "inactive"} />}
        onBack={() => navigate(automationUrls.list)}
      />
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-4">
          <SectionCard title={<PartTitle word="When">this happens</PartTitle>}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="About" required>
                <OptionSelect
                  value={module}
                  onChange={(next) => {
                    setModule(next);
                    setForm((known) => ({ ...known, event_type: "" }));
                  }}
                  options={catalogue.modules.map(({ key, label }) => ({ value: key, label }))}
                  placeholder="Choose what it is about"
                />
              </Field>
              <Field
                label="Event"
                required
                hint={event && eventText(catalogue, event)}
                labelAction={
                  <Button
                    variant="link"
                    size="sm"
                    className="h-auto p-0 leading-none"
                    onClick={() => setAddingEvent(true)}
                  >
                    Make your own
                  </Button>
                }
              >
                <OptionSelect
                  value={form.event_type}
                  onChange={(type) => setForm((known) => withEvent(catalogue, known, type))}
                  options={catalogue.events
                    .filter((known) => known.module === module)
                    .map(({ type, label }) => ({ value: type, label }))}
                  disabled={!module}
                  placeholder="Choose an event"
                />
              </Field>
            </div>
          </SectionCard>

          <SectionCard
            tone="orange"
            title={<PartTitle word="If">these conditions are met</PartTitle>}
            contentClassName="space-y-3"
          >
            {form.conditions.length === 0 && (
              <p className="text-sm text-muted-foreground">
                {event ? "No conditions, so it runs every time." : "Choose an event first."}
              </p>
            )}
            {form.conditions.length > 1 && (
              <OptionSelect
                value={form.match}
                onChange={(match) => change({ match })}
                options={[
                  { value: "all", label: "All of these are true" },
                  { value: "any", label: "At least one of these is true" },
                ]}
                aria-label="How many conditions have to be met"
              />
            )}
            {form.conditions.map((condition, index) => (
              <ConditionRow
                key={index}
                catalogue={catalogue}
                fields={fields}
                condition={condition}
                onChange={(next) => setConditions(replaceAt(form.conditions, index, next))}
                onRemove={() => setConditions(removeAt(form.conditions, index))}
              />
            ))}
            <Button
              variant="outline"
              size="sm"
              disabled={!event || form.conditions.length >= MAX_CONDITIONS}
              onClick={() => setConditions([...form.conditions, { field: "", operator: "" }])}
            >
              <Plus />
              Add condition
            </Button>
          </SectionCard>

          {form.actions.map((action, index) => (
            <SectionCard
              key={index}
              tone="blue"
              title={<PartTitle word="Then">send a webhook</PartTitle>}
              action={
                form.actions.length > 1 && (
                  <IconButton
                    label="Remove webhook"
                    icon={Trash2}
                    danger
                    onClick={() => setActions(removeAt(form.actions, index))}
                  />
                )
              }
            >
              <WebhookFields
                action={action}
                connections={connections}
                fields={fields}
                onChange={(next) => setActions(replaceAt(form.actions, index, next))}
                onConnectionAdded={onConnectionsChanged}
              />
            </SectionCard>
          ))}
          <Button
            variant="outline"
            size="sm"
            disabled={form.actions.length >= MAX_ACTIONS}
            onClick={() => setActions([...form.actions, NEW_ACTION])}
          >
            <Plus />
            Add another webhook
          </Button>
        </div>

        <div className="min-w-0 space-y-4 lg:sticky lg:top-4">
          <SectionCard title="In short" tone="purple" contentClassName="space-y-4">
            <AutomationSentence catalogue={catalogue} connections={connections} automation={form} />
            <Field label="Name" hint={form.name ? undefined : "Leave it empty to use the suggestion."}>
              <Input
                value={form.name}
                onChange={(typed) => change({ name: typed.target.value })}
                placeholder={suggestedName || "Name"}
                maxLength={120}
              />
            </Field>
            <div className="space-y-2">
              <Button className="w-full" disabled={isBusy} loading={saving.busy} onClick={() => handleSave(true)}>
                {form.is_active ? "Save" : "Save and turn on"}
              </Button>
              {!form.is_active && (
                <Button className="w-full" variant="outline" disabled={isBusy} onClick={() => handleSave(false)}>
                  Save and leave off
                </Button>
              )}
              <Button
                className="w-full"
                variant="outline"
                disabled={isBusy}
                loading={testing.busy}
                onClick={handleTest}
              >
                {!testing.busy && <Send />}
                Save and send a test
              </Button>
              <p className="text-xs text-muted-foreground">
                A test sends the details of your newest record to the receiver, marked as a test. It is sent even when
                the conditions are not met.
              </p>
            </div>
          </SectionCard>
          {testRun && (
            <SectionCard title="Test result" tone="purple" contentClassName="space-y-4">
              <RunOutcome run={testRun} />
              <RunPath run={testRun} catalogue={catalogue} />
            </SectionCard>
          )}
        </div>
      </div>
      {addingEvent && (
        <EventDialog
          catalogue={catalogue}
          onClose={() => setAddingEvent(false)}
          onSaved={async (type) => {
            setAddingEvent(false);
            await onCatalogueChanged();
            change({ event_type: type });
          }}
        />
      )}
    </div>
  );
};

/** The page that makes or changes one automation. */
export const AutomationEditor = ({ id, startEvent }: { id: string; startEvent?: string }) => {
  const isNew = id === "new";
  const navigate = useNavigate();
  const catalogue = useCatalogue();
  const connections = useConnections();
  const automation = useApiQuery({
    key: ["automations", "one", id],
    load: () => automationService.get(id),
    enabled: !isNew,
    failureMessage: "Couldn't load the automation",
    missingShownByPage: true,
  });
  const parts = isNew ? [catalogue, connections] : [catalogue, connections, automation];

  const failed = parts.find(({ missing }) => missing);
  if (failed) {
    return (
      <RecordError
        what="automation"
        error={failed.error}
        errorStatus={failed.errorStatus}
        onRetry={() => parts.forEach(({ refresh }) => refresh())}
        action={<Button onClick={() => navigate(automationUrls.list)}>Back to Event Binding</Button>}
      />
    );
  }
  if (!catalogue.data || !connections.data || (!isNew && !automation.data)) {
    return <FormSkeleton label="Loading automation" />;
  }
  return (
    <AutomationForm
      automation={automation.data ?? undefined}
      startEvent={startEvent}
      catalogue={catalogue.data}
      connections={connections.data}
      onCatalogueChanged={catalogue.refresh}
      onConnectionsChanged={connections.refresh}
    />
  );
};
