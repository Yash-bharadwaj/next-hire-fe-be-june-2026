import { useState } from "react";
import { Copy, Trash2 } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Banner } from "@/components/shared/Banner";
import { Field } from "@/components/shared/Field";
import { IconButton } from "@/components/shared/IconButton";
import { OptionSelect } from "@/components/shared/OptionSelect";
import { TagInput } from "@/components/shared/TagInput";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useConfirm } from "@/hooks/use-confirm";
import { useAction } from "@/hooks/useAction";
import { isAllowed } from "@/lib/access";
import {
  modulePermissions,
  moduleReadings,
  recordFields,
  startGap,
  suggestedTrigger,
  templateUrls,
  toOptions,
} from "@/lib/automations";
import { agentFormGap, readParameters, USUAL_MINUTES } from "@/lib/agents";
import { instructionsGap } from "@/lib/templates";
import type { Catalogue } from "@/services/automationService";
import { templateService, type TemplateContent, type TemplateInput } from "@/services/templateService";
import { AgentReach, NO_REACH, hasReach } from "../AgentReach";
import { DetailText } from "../DetailText";
import { areaOf, savedAgent, type Agent } from "./agentLook";
import { StartFields } from "./StartFields";

const EXAMPLE = '{"max_tokens": 1000}';
const ANSWER_FORMS = [
  { value: "text", label: "Text" },
  { value: "table", label: "Table" },
];

interface AgentDialogProps {
  /** Left out for a new one. */
  agent?: Agent;
  catalogue: Catalogue;
  onSaved: () => Promise<void>;
  onClose: () => void;
}

/** The form of an AI agent, to create one or to configure it. */
export const AgentDialog = ({ agent, catalogue, onSaved, onClose }: AgentDialogProps) => {
  const navigate = useNavigate();
  const confirm = useConfirm();
  const { busy, run, runAndConfirm } = useAction();
  const saved = agent && savedAgent(agent);
  const [name, setName] = useState(agent?.name ?? "");
  const [module, setModule] = useState(agent?.module ?? "");
  const [content, setContent] = useState<TemplateContent>(agent?.content ?? {});
  // A saved one goes on as it does. For another, the usual start is only a suggestion.
  const [trigger, setTrigger] = useState(
    () => (saved ? (saved.trigger ?? null) : agent && suggestedTrigger(catalogue, agent)) ?? null,
  );
  // These two have places of their own.
  const { minutes_saved, hourly_cost: _cost, temperature: _temperature, ...others } = agent?.content.parameters ?? {};
  const [minutes, setMinutes] = useState(minutes_saved === undefined ? "" : String(minutes_saved));
  const [parameters, setParameters] = useState(Object.keys(others).length ? JSON.stringify(others) : "");
  // How a new agent answers. More answers can be added later, under "Answers and Data".
  const [columns, setColumns] = useState<string[]>();
  const [problem, setProblem] = useState<string>();
  const ownArea = agent && areaOf(catalogue, agent)?.key;
  // Automations rely on the record that an agent reads, so that one stays. A ready-made agent can help with
  // another part of the business than its record says: one for candidates reads their submission.
  const areas = catalogue.choices.agent_areas.filter(
    (one) => !agent || one.module === agent.module || one.key === ownArea,
  );
  const area = content.area ?? ownArea ?? "";
  const models = catalogue.agent_models ?? [];
  const change = (changes: TemplateContent) => setContent((known) => ({ ...known, ...changes }));

  const handleSubmit = async () => {
    const gap =
      agentFormGap({ name, module, content, parameters, isNew: !agent }) ??
      instructionsGap(catalogue, module, content.instructions) ??
      startGap(catalogue, trigger) ??
      (columns?.length === 0 ? "Give the table its columns" : undefined);
    setProblem(gap);
    if (gap) {
      return;
    }
    const input: TemplateInput = {
      kind: "agent",
      name,
      module,
      title: "",
      content: {
        // A new agent reads the longer texts too, and answers in one text.
        readings: moduleReadings(catalogue, module).map(({ key }) => key),
        answers: [{ key: "answer", label: "Answer", ...(columns ? { type: "table", columns } : { type: "text" }) }],
        ...content,
        parameters: { ...readParameters(parameters), ...(minutes.trim() && { minutes_saved: Number(minutes) }) },
      },
      trigger,
    };
    const stored = await run(() => (saved ? templateService.update(saved.id, input) : templateService.create(input)), {
      success: saved ? "Configuration saved" : "AI agent created",
      failure: "Couldn't save the agent",
    });
    if (!stored) return;
    await onSaved();
    onClose();
  };

  const handleDelete = async () => {
    if (!saved) return;
    const agreed = await confirm({
      title: `Delete ${saved.name}?`,
      description: "This action cannot be undone.",
      confirmText: "Delete",
      variant: "destructive",
    });
    const messages = { success: "Agent deleted", failure: "Couldn't delete the agent" };
    if (!agreed || !(await runAndConfirm(() => templateService.remove(saved.id), messages))) return;
    await onSaved();
    onClose();
  };

  const nameField = (
    <Field label="Agent Name" required>
      <Input
        value={name}
        onChange={({ target }) => setName(target.value)}
        maxLength={120}
        placeholder="e.g., Smart Resume Analyzer"
      />
    </Field>
  );
  const contextField = (
    <Field label={agent ? "Context" : "Context/Module"} required>
      <OptionSelect
        value={area}
        onChange={(next) => {
          const record = agent ? module : (areas.find(({ key }) => key === next)?.module ?? "");
          // Another record brings other permissions along.
          change({
            area: next,
            ...(record !== module && { permission: undefined, ...NO_REACH }),
          });
          setModule(record);
          if (record !== module) setTrigger(suggestedTrigger(catalogue, { module: record }));
        }}
        options={toOptions(areas)}
        placeholder="Select context or module"
      />
    </Field>
  );

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent size={agent ? "xl" : "lg"}>
        <DialogHeader>
          <DialogTitle>{agent ? "Configure AI Agent" : "Create New AI Agent"}</DialogTitle>
          <DialogDescription>
            {agent ? "Change how this agent behaves." : "Say what the agent does and when it runs."}
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-6"
          onSubmit={(event) => {
            event.preventDefault();
            void handleSubmit();
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            {nameField}
            {agent ? (
              contextField
            ) : (
              <Field label="Agent Type" required>
                <OptionSelect
                  value={content.type ?? ""}
                  onChange={(type) => change({ type })}
                  options={toOptions(catalogue.choices.agent_types)}
                  placeholder="Select agent type"
                />
              </Field>
            )}
          </div>
          {!agent && contextField}
          <Field label="Description" required={!agent}>
            <Textarea
              value={content.description ?? ""}
              onChange={({ target }) => change({ description: target.value })}
              maxLength={1000}
              placeholder="Describe what this AI agent does..."
              rows={3}
            />
          </Field>
          <StartFields
            catalogue={catalogue}
            module={module}
            content={content}
            trigger={trigger}
            onChange={setTrigger}
          />
          <Field label={agent ? "Permission" : "Required Permission"} required={!agent}>
            <OptionSelect
              value={content.permission ?? ""}
              onChange={(permission) => change({ permission })}
              options={toOptions(modulePermissions(catalogue, module))}
              placeholder={module ? "Select required permission" : "Select the context first"}
              disabled={!module}
            />
          </Field>
          {models.length > 1 && (
            <Field label="AI Model" hint="Whoever manages AI Models decides which ones you can choose.">
              <OptionSelect
                value={models.some(({ id }) => id === content.model) ? content.model! : models[0].id}
                onChange={(model) => change({ model: model === models[0].id ? undefined : model })}
                options={models.map(({ id, label }, index) => ({
                  value: id,
                  label: index === 0 ? `${label} (usual)` : label,
                }))}
              />
            </Field>
          )}
          <DetailText
            label="System Prompt"
            value={content.instructions ?? ""}
            onChange={(instructions) => change({ instructions })}
            fields={recordFields(catalogue, module)}
            maxLength={5000}
            placeholder="Enter the detailed system prompt for this AI agent..."
            rows={agent ? 5 : 4}
            hint={
              module
                ? `"Insert a detail" puts a field of the context in the prompt. It is filled in each time the agent works.`
                : "Select the context first, and you can insert its fields here."
            }
          />
          {hasReach(catalogue, module) && (
            <AgentReach module={module} content={content} catalogue={catalogue} onChange={change} />
          )}
          {!agent && (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Answer">
                <OptionSelect
                  value={columns ? "table" : "text"}
                  onChange={(form) => setColumns(form === "table" ? [] : undefined)}
                  options={ANSWER_FORMS}
                />
              </Field>
              {columns && (
                <Field label="Columns" hint="Press Enter after each one, such as Date, Headline and Link.">
                  <TagInput value={columns} onChange={setColumns} placeholder="Such as: Date" tone="blue" />
                </Field>
              )}
            </div>
          )}
          <Field label={agent ? "Parameters (JSON)" : "Parameters (Optional)"}>
            <Textarea
              value={parameters}
              onChange={({ target }) => setParameters(target.value)}
              placeholder={EXAMPLE}
              rows={agent ? 3 : 2}
              spellCheck={false}
            />
          </Field>
          {agent && (
            <Field
              label="Minutes Saved per Task"
              hint="How long you would take for the same work. The cost savings are counted with it."
            >
              <Input
                type="number"
                min={0}
                max={1440}
                value={minutes}
                onChange={({ target }) => setMinutes(target.value)}
                placeholder={`${USUAL_MINUTES}`}
              />
            </Field>
          )}
          <DialogFooter className="flex-wrap gap-2">
            {/* Down here, where it is seen without scrolling. */}
            {problem && <Banner tone="error" title={problem} className="basis-full" />}
            {saved && (
              <div className="flex flex-wrap items-center gap-1 sm:mr-auto">
                <Button type="button" variant="outline" onClick={() => navigate(templateUrls.edit("agent", saved.id))}>
                  Answers and Data
                </Button>
                <IconButton
                  label="Duplicate"
                  icon={Copy}
                  onClick={() => navigate(templateUrls.create("agent", { copy: saved.id }))}
                />
                {isAllowed(saved, "automation.manageTemplate") && (
                  <IconButton label="Delete" icon={Trash2} danger onClick={handleDelete} />
                )}
              </div>
            )}
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={busy} disabled={busy}>
              {agent ? "Save Configuration" : "Create Agent"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
