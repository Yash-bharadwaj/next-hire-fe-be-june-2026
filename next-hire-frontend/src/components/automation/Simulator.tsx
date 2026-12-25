import { useMemo, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { FlaskConical, Plus, Send, Trash2, Workflow } from "lucide-react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Banner } from "@/components/shared/Banner";
import { Field } from "@/components/shared/Field";
import { IconButton } from "@/components/shared/IconButton";
import { OptionSelect } from "@/components/shared/OptionSelect";
import { SectionCard } from "@/components/shared/SectionCard";
import { EmptyState, ErrorState } from "@/components/shared/States";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { RowsSkeleton } from "@/components/Skeletons";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { useAction } from "@/hooks/useAction";
import { useDebounced } from "@/hooks/useDebounced";
import {
  automationUrls,
  eventText,
  findEvent,
  moduleLabel,
  recordFields,
  toOptions,
  type FieldInfo,
} from "@/lib/automations";
import { getErrorMessage } from "@/lib/errors";
import { toDayValue } from "@/lib/format";
import { removeAt, replaceAt } from "@/lib/lists";
import { simulatorService, type SimulatedRun, type Simulation } from "@/services/automationActivityService";
import { automationService, type Catalogue, type Sample } from "@/services/automationService";
import { RunPath } from "./RunPath";
import { ValueInput } from "./ValueInput";

interface OtherValue {
  path: string;
  value: string;
}

/** What the record says now, the way the control for the field takes it. */
const currentValue = (context: Simulation["context"] | undefined, { path, type }: FieldInfo): string => {
  const [part, name] = path.split(".");
  const value = context?.[part]?.[name];
  if (value === null || value === undefined) return "";
  if (Array.isArray(value)) return value.join(", ");
  return type === "date" ? toDayValue(new Date(String(value))) : String(value);
};

/** The details that conditions looked at and that still have the record's own value. */
const lookedAt = (simulated: SimulatedRun[], values: OtherValue[]) =>
  [...new Set(simulated.flatMap(({ checks }) => checks.map(({ condition }) => condition.field)))].filter(
    (path) => !values.some((value) => value.path === path),
  );

/** What one automation would do, with a way to try it for real. */
const SimulatedCard = ({ run, sample, catalogue }: { run: SimulatedRun; sample: Sample; catalogue: Catalogue }) => {
  const navigate = useNavigate();
  const { busy, run: act } = useAction();
  const { id, name, is_active } = run.automation;

  const handleTest = async () => {
    const tested = await act(() => automationService.test(id, sample), {
      success: ({ status }) => (status === "done" ? "Run completed" : "Run started"),
      failure: "Couldn't run the event binding",
    });
    if (tested) navigate(automationUrls.run(tested.id));
  };

  return (
    <SectionCard
      tone="blue"
      title={
        <Link to={automationUrls.edit(id)} className="hover:underline">
          {name}
        </Link>
      }
      action={<StatusBadge kind="setup" value={is_active ? "active" : "inactive"} />}
      contentClassName="space-y-4"
    >
      {!is_active && <Banner>It is turned off. This is what it would do if you turned it on.</Banner>}
      <RunPath run={run} catalogue={catalogue} />
      <Button variant="outline" size="sm" loading={busy} onClick={handleTest}>
        {!busy && <Send />}
        Run now
      </Button>
    </SectionCard>
  );
};

/** Chooses an event and a record, and shows what automations would do. Nothing is sent. */
export const Simulator = ({ catalogue }: { catalogue: Catalogue }) => {
  const [params] = useSearchParams();
  const opening = findEvent(catalogue, params.get("type") ?? "");
  const [module, setModule] = useState(opening?.module ?? "");
  const [type, setType] = useState(opening?.type ?? "");
  const [record, setRecord] = useState<{ id: string; label: string }>();
  const [values, setValues] = useState<OtherValue[]>([]);
  const [search, setSearch] = useState("");

  const event = findEvent(catalogue, type);
  const fields = useMemo(
    () =>
      module
        ? recordFields(catalogue, module)
            // "Is hired" stays about someone who is hired.
            .filter(({ path }) => !event?.to || path !== `${module}.${event.field}`)
        : [],
    [catalogue, module, event],
  );

  const term = useDebounced(search, 300);
  const records = useQuery({
    queryKey: ["automations", "sample-records", module, term],
    queryFn: () => simulatorService.findRecords(module, term),
    enabled: !!module,
    placeholderData: keepPreviousData,
  });

  const sample: Sample = {
    record_id: record?.id,
    values: Object.fromEntries(values.filter(({ path }) => path).map(({ path, value }) => [path, value])),
  };
  const settled = useDebounced(JSON.stringify(sample), 400);
  const simulation = useQuery({
    queryKey: ["automations", "simulation", type, settled],
    queryFn: () => simulatorService.simulate(type, JSON.parse(settled)),
    enabled: !!type,
    placeholderData: (before, query) => (query?.queryKey[2] === type ? before : undefined),
    // Automations and records may have changed since the last time.
    staleTime: 0,
    gcTime: 0,
  });
  const result = simulation.data;

  const chooseModule = (next: string) => {
    setModule(next);
    setType("");
    setRecord(undefined);
    setValues([]);
  };
  const addValue = (path = "") => {
    const field = fields.find((known) => known.path === path);
    setValues([...values, { path, value: field ? currentValue(result?.context, field) : "" }]);
  };
  const suggested = result
    ? lookedAt(result.simulated, values).flatMap((path) => fields.find((field) => field.path === path) ?? [])
    : [];

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[22rem_minmax(0,1fr)]">
      <SectionCard title="Choose an event" tone="purple" contentClassName="space-y-4">
        <Field label="About" required>
          <OptionSelect
            value={module}
            onChange={chooseModule}
            options={toOptions(catalogue.modules)}
            placeholder="Choose what it is about"
          />
        </Field>
        <Field label="Event" required hint={event && eventText(catalogue, event)}>
          <OptionSelect
            value={type}
            onChange={setType}
            options={catalogue.events
              .filter((known) => known.module === module)
              .map((known) => ({ value: known.type, label: known.label }))}
            disabled={!module}
            placeholder="Choose an event"
          />
        </Field>
        <Field
          label={module ? moduleLabel(catalogue, module) : "Record"}
          hint={record ? undefined : "Your newest one, unless you choose another."}
        >
          <Combobox
            options={(records.data ?? []).map(({ id, label }) => ({ value: id, label }))}
            value={record?.id}
            selectedLabel={record?.label}
            onChange={(id) => setRecord(records.data?.find((known) => known.id === id))}
            onSearch={setSearch}
            loading={records.isLoading}
            disabled={!module}
            placeholder={result?.record.label ?? "The newest one"}
            searchPlaceholder="Search by name..."
          />
        </Field>
        {type && (
          <div className="space-y-3">
            <div>
              <p className="text-sm font-medium text-foreground/80">Other values</p>
              <p className="text-xs text-muted-foreground">Only for this preview. The record itself stays as it is.</p>
            </div>
            {values.map(({ path, value }, index) => {
              const field = fields.find((known) => known.path === path);
              return (
                <div key={index} className="flex items-start gap-2">
                  <div className="min-w-0 flex-1 space-y-2">
                    <Combobox
                      options={fields.map((known) => ({ value: known.path, label: known.fullLabel }))}
                      value={path}
                      onChange={(next) => {
                        const chosen = fields.find((known) => known.path === next);
                        const now = chosen ? currentValue(result?.context, chosen) : "";
                        setValues(replaceAt(values, index, { path: next, value: now }));
                      }}
                      placeholder="Choose a detail"
                      searchPlaceholder="Search details..."
                      aria-label="Detail"
                    />
                    {field && (
                      <ValueInput
                        field={field}
                        value={value}
                        onChange={(next) => setValues(replaceAt(values, index, { path, value: next }))}
                        label={field.fullLabel}
                        anyLabel="Empty"
                      />
                    )}
                  </div>
                  <IconButton
                    label="Remove value"
                    icon={Trash2}
                    size="icon"
                    danger
                    onClick={() => setValues(removeAt(values, index))}
                  />
                </div>
              );
            })}
            <div className="flex flex-wrap gap-2">
              {suggested.map(({ path, fullLabel }) => (
                <Button
                  key={path}
                  variant="outline"
                  size="sm"
                  className="h-auto min-h-8 whitespace-normal text-left"
                  onClick={() => addValue(path)}
                >
                  <Plus />
                  {fullLabel}
                </Button>
              ))}
              <Button variant="outline" size="sm" onClick={() => addValue()}>
                <Plus />
                Another detail
              </Button>
            </div>
          </div>
        )}
      </SectionCard>

      <div className="min-w-0 space-y-4" aria-busy={simulation.isFetching}>
        {!type ? (
          <SectionCard title="What would happen">
            <EmptyState
              icon={FlaskConical}
              title="See it before it happens"
              description="Choose an event. You see what each of your event bindings would do, and nothing is sent or saved."
            />
          </SectionCard>
        ) : simulation.error ? (
          <SectionCard title="What would happen">
            <ErrorState
              compact
              message={getErrorMessage(simulation.error, "Couldn't show the event")}
              onRetry={() => simulation.refetch()}
            />
          </SectionCard>
        ) : !result ? (
          <SectionCard title="What would happen">
            <RowsSkeleton label="Loading the event" />
          </SectionCard>
        ) : result.simulated.length === 0 ? (
          <SectionCard title="What would happen">
            <EmptyState
              icon={Workflow}
              title="Nothing would happen"
              description="None of your event bindings waits for this event."
              action={
                <Button asChild variant="outline" size="sm">
                  <Link to={automationUrls.create({ event: type })}>Automate it</Link>
                </Button>
              }
            />
          </SectionCard>
        ) : (
          <>
            <Banner title="Nothing was sent or saved">This is what would happen with {result.record.label}.</Banner>
            {result.simulated.map((run) => (
              <SimulatedCard key={run.automation.id} run={run} sample={sample} catalogue={catalogue} />
            ))}
          </>
        )}
      </div>
    </div>
  );
};
