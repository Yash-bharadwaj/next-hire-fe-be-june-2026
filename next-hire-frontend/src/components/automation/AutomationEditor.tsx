import { useState, type ReactNode } from "react";
import {
  Bell,
  Bot,
  FileText,
  ListTodo,
  Mail,
  Plug,
  Plus,
  Replace,
  Send,
  Trash2,
  Webhook,
  type LucideIcon,
} from "lucide-react";
import { Navigate, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Banner } from "@/components/shared/Banner";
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
import { useUnsavedChanges } from "@/hooks/useUnsavedChanges";
import { myTimeZone } from "@/lib/here";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useCatalogue, useConnections, useTemplates } from "@/hooks/useAutomations";
import {
  actionLabel,
  answerFields,
  automationUrls,
  eventFields,
  eventText,
  findEvent,
  findGap,
  isWrittenByAi,
  newAction,
  newAutomation,
  withAgents,
  suggestName,
  templateUrls,
  textFields,
  toOptions,
  withEvent,
  withAction,
  withoutTaskWait,
  turnedOnText,
} from "@/lib/automations";
import { removeAt, replaceAt } from "@/lib/lists";
import {
  automationService,
  type Action,
  type ActionKind,
  type Automation,
  type AutomationInput,
  type AutomationRunDetail,
  type Catalogue,
  type Condition,
  type Connection,
  type Version,
} from "@/services/automationService";
import type { Template } from "@/services/templateService";
import { ActionFields } from "./ActionFields";
import { AutomationSentence } from "./AutomationSentence";
import { ConditionRow } from "./ConditionRow";
import { EventDialog } from "./EventDialog";
import { RunOutcome } from "./RunOutcome";
import { RunPath } from "./RunPath";
import { TimingFields } from "./TimingFields";
import { VersionsCard } from "./VersionsCard";

const MAX_CONDITIONS = 10;
const ACTION_ICONS: Record<ActionKind, LucideIcon> = {
  email: Mail,
  task: ListTodo,
  notice: Bell,
  document: FileText,
  change: Replace,
  webhook: Webhook,
  call: Plug,
  agent: Bot,
};

const PartTitle = ({ word, children }: { word: string; children: ReactNode }) => (
  <span className="flex items-center gap-2">
    <span className="rounded-md bg-primary px-2 py-0.5 text-sm text-primary-foreground">{word}</span>
    {children}
  </span>
);

interface AutomationFormProps {
  /** Left out for a new one. */
  automation?: Automation;
  /** What a new one starts with. */
  start: AutomationInput;
  catalogue: Catalogue;
  connections: Connection[];
  templates: Template[];
  onCatalogueChanged: () => Promise<void>;
  onConnectionsChanged: () => void;
}

const AutomationForm = ({
  automation,
  start,
  catalogue,
  connections,
  templates,
  onCatalogueChanged,
  onConnectionsChanged,
}: AutomationFormProps) => {
  const navigate = useNavigate();
  const [form, setForm] = useState<AutomationInput>(() => {
    const { name, event_type, timing, match, conditions, actions, is_active } = automation ?? start;
    return { name, event_type, timing, match, conditions, actions: actions.map(withoutTaskWait), is_active };
  });
  // A test saves first, so a new automation can exist before this page is left.
  const [savedId, setSavedId] = useState(automation?.id);
  const [timesSaved, setTimesSaved] = useState(0);
  const [module, setModule] = useState(findEvent(catalogue, form.event_type)?.module ?? "");
  const [addingEvent, setAddingEvent] = useState(false);
  const [testRun, setTestRun] = useState<AutomationRunDetail>();
  const [gap, setGap] = useState<string>();
  const saving = useAction();
  const testing = useAction();
  const { leave, markSaved } = useUnsavedChanges(form);

  const change = (changes: Partial<AutomationInput>) => setForm((known) => ({ ...known, ...changes }));
  const setConditions = (conditions: Condition[]) => change({ conditions });
  const setActions = (actions: Action[]) => change({ actions });

  const event = findEvent(catalogue, form.event_type);
  const fields = eventFields(catalogue, event);
  const takenKeys = answerFields(form.actions, form.actions.length).map(({ name }) => name);
  const suggestedName = suggestName(catalogue, form, connections);

  const store = async (is_active: boolean) => {
    const time_zone = myTimeZone();
    const input = { ...form, is_active, time_zone, name: form.name.trim() || suggestedName };
    const saved = savedId ? await automationService.update(savedId, input) : await automationService.create(input);
    setSavedId(saved.id);
    setTimesSaved((times) => times + 1);
    markSaved();
    change({ is_active });
    return saved;
  };

  const isComplete = () => {
    const missing = findGap(catalogue, form, templates, connections);
    setGap(missing);
    return !missing;
  };

  const handleSave = async (is_active: boolean) => {
    if (!isComplete()) return;
    const saved = await saving.run(() => store(is_active), {
      success: is_active ? turnedOnText(catalogue, form) : "Saved. It is turned off.",
      failure: "Couldn't save the event",
    });
    if (saved) navigate(automationUrls.list);
  };

  const handleTest = async () => {
    if (!isComplete()) return;
    setTestRun(undefined);
    const run = await testing.run(async () => automationService.test((await store(form.is_active)).id), {
      // Anything else is explained under "Run result".
      success: ({ status }) => (status === "done" ? "Saved and completed successfully" : "Event saved"),
      failure: "Couldn't run the event",
    });
    if (run) setTestRun(run);
  };

  const handleBringBack = ({ number, content }: Version<AutomationInput>) => {
    setForm((known) => ({ ...known, ...content }));
    setModule(findEvent(catalogue, content.event_type)?.module ?? "");
    toast.success(`Version ${number} is back in the editor. Save to use it.`);
  };

  const isBusy = saving.busy || testing.busy;

  return (
    <div className="space-y-4">
      <PageHeader
        title={savedId ? "Edit Event" : "Create Event"}
        description="Choose what starts it, when it applies, and what it does"
        badges={savedId && <StatusBadge kind="setup" value={form.is_active ? "active" : "inactive"} />}
        onBack={() => leave(() => navigate(automationUrls.list))}
      />
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-4">
          <SectionCard title={<PartTitle word="When">Trigger</PartTitle>}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="About" required>
                <OptionSelect
                  value={module}
                  onChange={(next) => {
                    setModule(next);
                    setForm((known) => ({ ...known, event_type: "" }));
                  }}
                  options={toOptions(catalogue.modules)}
                  placeholder="Choose what it is about"
                />
              </Field>
              <Field
                label="What Happens"
                required
                hint={event?.hint ?? (event && !event.time && eventText(catalogue, event))}
                labelAction={
                  <Button
                    variant="link"
                    size="sm"
                    className="h-auto p-0 leading-none"
                    onClick={() => setAddingEvent(true)}
                  >
                    Create Your Own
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
                  placeholder="Choose what happens"
                />
              </Field>
            </div>
            {event?.time && form.timing && (
              <div className="mt-4">
                <TimingFields
                  time={event.time}
                  timing={form.timing}
                  allUnits={catalogue.choices.units}
                  onChange={(timing) => change({ timing })}
                />
              </div>
            )}
          </SectionCard>

          <SectionCard tone="orange" title={<PartTitle word="If">Conditions</PartTitle>} contentClassName="space-y-3">
            {form.conditions.length === 0 && (
              <p className="text-sm text-muted-foreground">
                {event ? "No conditions, so it runs every time." : "Choose a trigger first."}
              </p>
            )}
            {form.conditions.length > 1 && (
              <OptionSelect
                value={form.match}
                onChange={(match) => change({ match })}
                options={toOptions(catalogue.choices.matches)}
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
              Add Condition
            </Button>
          </SectionCard>

          {form.actions.map((action, index) => (
            <SectionCard
              key={index}
              tone="blue"
              title={<PartTitle word="Then">{actionLabel(catalogue, action.kind)}</PartTitle>}
              action={
                <IconButton
                  label="Remove Action"
                  icon={Trash2}
                  danger
                  onClick={() => setActions(removeAt(form.actions, index))}
                />
              }
            >
              <ActionFields
                action={action}
                event={event}
                catalogue={catalogue}
                connections={connections}
                templates={templates}
                fields={textFields(catalogue, event, form.actions, index)}
                takenKeys={takenKeys}
                asksFirst={isWrittenByAi(action, form.actions.slice(0, index), connections)}
                onChange={(next) => setActions(withAction(form.actions, index, next, templates))}
                onConnectionAdded={onConnectionsChanged}
                automationId={savedId}
                isLast={index === form.actions.length - 1}
              />
            </SectionCard>
          ))}
          {form.actions.length === 0 && (
            <SectionCard
              tone="blue"
              title={<PartTitle word="Then">Choose Action</PartTitle>}
              contentClassName="grid grid-cols-2 gap-2 sm:grid-cols-4"
            >
              {catalogue.choices.actions.map(({ key, label }) => {
                const Icon = ACTION_ICONS[key];
                return (
                  <Button
                    key={key}
                    variant="outline"
                    className="h-auto flex-col gap-2 whitespace-normal py-4"
                    disabled={!event}
                    onClick={() => setActions([newAction(key, event)])}
                  >
                    <Icon />
                    {label}
                  </Button>
                );
              })}
            </SectionCard>
          )}
          {form.actions.length > 0 && (
            <p className="text-sm text-muted-foreground">
              {form.actions.length > 1
                ? "This event was made with several actions, and still does all of them. A new event does one thing."
                : "An event does one thing. For anything else, create another event with the same trigger."}
            </p>
          )}
        </div>

        <div className="min-w-0 space-y-4 lg:sticky lg:top-4">
          <SectionCard title="Summary" tone="purple" contentClassName="space-y-4">
            <AutomationSentence catalogue={catalogue} connections={connections} automation={form} />
            <Field label="Name" hint="Leave it empty to use the suggestion.">
              <Input
                value={form.name}
                onChange={(typed) => change({ name: typed.target.value })}
                placeholder={suggestedName || "Name"}
                maxLength={120}
              />
            </Field>
            {gap && gap === findGap(catalogue, form, templates, connections) && (
              <Banner tone="warning" title="Not complete yet">
                <p>{gap}</p>
              </Banner>
            )}
            <div className="space-y-2">
              <Button className="w-full" disabled={isBusy} loading={saving.busy} onClick={() => handleSave(true)}>
                {form.is_active ? "Save" : "Save and Turn On"}
              </Button>
              {!form.is_active && (
                <Button className="w-full" variant="outline" disabled={isBusy} onClick={() => handleSave(false)}>
                  Save Only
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
                Save and Run Now
              </Button>
              <p className="text-xs text-muted-foreground">
                Runs once with your newest record, even when the conditions are not met. Emails, tasks and notices go
                only to you. Records stay as they are. An AI agent really answers, and an integration really does its
                work in the other system.
              </p>
            </div>
          </SectionCard>
          {testRun && (
            <SectionCard title="Run Result" tone="purple" contentClassName="space-y-4">
              <RunOutcome run={testRun} />
              <RunPath run={testRun} catalogue={catalogue} />
            </SectionCard>
          )}
          {savedId && (
            <VersionsCard
              queryKey={["automations", "versions", savedId, String(timesSaved)]}
              load={() => automationService.listVersions(savedId)}
              onBringBack={handleBringBack}
            />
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
export const AutomationEditor = ({ id, from }: { id: string; from: { event?: string; idea?: string } }) => {
  const isNew = id === "new";
  const navigate = useNavigate();
  const catalogue = useCatalogue();
  const connections = useConnections();
  const templates = useTemplates();
  const automation = useApiQuery({
    key: ["automations", "one", id],
    load: () => automationService.get(id),
    enabled: !isNew,
    failureMessage: "Couldn't load the event",
    missingShownByPage: true,
    forgets: true,
  });
  const shared = [catalogue, connections, templates];
  const parts = isNew ? shared : [...shared, automation];

  const failed = parts.find(({ missing }) => missing);
  if (failed) {
    return (
      <RecordError
        what="event"
        error={failed.error}
        errorStatus={failed.errorStatus}
        onRetry={() => parts.forEach(({ refresh }) => refresh())}
        action={<Button onClick={() => navigate(automationUrls.list)}>Back to Event Binding</Button>}
      />
    );
  }
  if (!catalogue.data || !connections.data || !templates.data || (!isNew && !automation.data)) {
    return <FormSkeleton label="Loading event" />;
  }
  const agentId = automation.data?.agent_id;
  if (agentId) return <Navigate to={templateUrls.configure(agentId)} replace />;
  const start = newAutomation(catalogue.data, from);
  return (
    <AutomationForm
      automation={automation.data ?? undefined}
      start={withAgents(start, templates.data.templates, findEvent(catalogue.data, start.event_type))}
      catalogue={catalogue.data}
      connections={connections.data}
      templates={templates.data.templates}
      onCatalogueChanged={catalogue.refresh}
      onConnectionsChanged={connections.refresh}
    />
  );
};
