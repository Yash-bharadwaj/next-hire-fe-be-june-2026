import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Banner } from "@/components/shared/Banner";
import { Field } from "@/components/shared/Field";
import { OptionSelect } from "@/components/shared/OptionSelect";
import { SectionCard } from "@/components/shared/SectionCard";
import { ToneBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import { useAction } from "@/hooks/useAction";
import { useConnections } from "@/hooks/useAutomations";
import { toOptions, type FieldInfo } from "@/lib/automations";
import { formatDateTime } from "@/lib/format";
import { inCounts } from "@/lib/mappings";
import type { Catalogue } from "@/services/automationService";
import { templateService, type FetchPlan, type Incoming } from "@/services/templateService";
import { OperationInputs } from "../integrations/OperationInputs";
import { OperationPicker } from "../integrations/OperationPicker";

const LAST: FieldInfo = {
  name: "last",
  label: "Time of the Last Fetch",
  type: "text",
  path: "fetch.last",
  fullLabel: "Time of the last fetch",
};
const EMPTY: FetchPlan = { connection_id: "", operation: "", values: {}, every: 60 };

interface FetchCardProps {
  templateId: string;
  fetch: Incoming["fetch"];
  catalogue: Catalogue;
  onChanged: () => Promise<unknown>;
}

/** Asks a connected system for new records every now and then. */
export const FetchCard = ({ templateId, fetch, catalogue, onChanged }: FetchCardProps) => {
  const connections = useConnections().data ?? [];
  // Empty until something is changed here, so what is saved shows through.
  const [changed, setChanged] = useState<FetchPlan>();
  const { busy, run } = useAction();
  const plan = changed ?? fetch ?? EMPTY;
  const { connection_id, operation: operationKey, values, every } = plan;
  const operation = connections
    .find(({ id }) => id === connection_id)
    ?.operations.find(({ key }) => key === operationKey);
  const isOn = !!fetch?.is_active;
  const last = fetch?.last;

  const save = async (is_active: boolean, success?: string) => {
    const saved = await run(
      () => templateService.saveFetch(templateId, { connection_id, operation: operationKey, values, every, is_active }),
      { success, failure: "Couldn't save it" },
    );
    if (!saved) return false;
    await onChanged();
    setChanged(undefined);
    return true;
  };

  const handleNow = async () => {
    if ((changed || !fetch) && !(await save(isOn))) return;
    const result = await run(() => templateService.fetchNow(templateId), { failure: "Couldn't fetch" });
    if (!result) return;
    await onChanged();
    if (!result.problem) toast.success(`Fetched: ${inCounts(result) || "nothing new"}`);
  };

  return (
    <SectionCard
      title={
        <span className="flex flex-wrap items-center gap-2">
          Automatic Fetch
          <ToneBadge tone={isOn ? "green" : "gray"}>{isOn ? "On" : "Off"}</ToneBadge>
        </span>
      }
      tone="purple"
      action={
        <Button
          variant="outline"
          size="sm"
          loading={busy}
          disabled={!operation}
          onClick={() => save(!isOn, isOn ? "Turned off" : "Turned on")}
        >
          {isOn ? "Turn Off Fetch" : "Turn On Fetch"}
        </Button>
      }
      contentClassName="space-y-4"
    >
      <p className="text-sm text-muted-foreground">
        We ask a connected system for its records every now and then, and this mapping turns them into yours. Use it
        when the other system can't send them by itself.
      </p>
      <OperationPicker
        connections={connections}
        connectionId={connection_id}
        operationKey={operationKey}
        onChoose={({ id }, key) => setChanged({ connection_id: id, operation: key, values: {}, every })}
      />
      {operation && (
        <>
          <OperationInputs
            operation={operation}
            values={values}
            onChange={(next) => setChanged({ ...plan, values: next })}
            fields={[LAST]}
          />
          <Field label="How Often" className="sm:max-w-xs">
            <OptionSelect
              value={String(every)}
              onChange={(next) => setChanged({ ...plan, every: Number(next) })}
              options={toOptions(catalogue.choices.fetch_every)}
            />
          </Field>
          <div className="flex flex-wrap items-center gap-2">
            {changed && fetch && (
              <Button size="sm" loading={busy} onClick={() => save(isOn, "Saved")}>
                Save Changes
              </Button>
            )}
            <Button variant="outline" size="sm" loading={busy} onClick={handleNow}>
              <RefreshCw />
              Fetch Now
            </Button>
            {last && !last.problem && (
              <p className="text-sm text-muted-foreground">
                Last fetched {formatDateTime(last.at)}: {inCounts(last) || "nothing new"}.
                {isOn && fetch.next_at && ` Next: ${formatDateTime(fetch.next_at)}.`}
              </p>
            )}
          </div>
        </>
      )}
      {last?.problem && (
        <Banner tone="error" title={last.problem.title}>
          <p>{last.problem.advice}</p>
          {last.problem.detail && <p className="text-xs">{last.problem.detail}</p>}
        </Banner>
      )}
    </SectionCard>
  );
};
