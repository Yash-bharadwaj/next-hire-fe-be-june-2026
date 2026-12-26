import { useMemo, useState } from "react";
import { Gauge, Pencil } from "lucide-react";
import { toast } from "sonner";
import { Field } from "@/components/shared/Field";
import { FormDialog } from "@/components/shared/FormDialog";
import { IconCard } from "@/components/shared/IconCard";
import { SimpleTable, type SimpleColumn } from "@/components/shared/SimpleTable";
import { ToneBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { Input } from "@/components/ui/input";
import { useAction } from "@/hooks/useAction";
import { formatTokens, LIMIT_ROWS, limitText, readLimit } from "@/lib/ai";
import { formatExactCurrency } from "@/lib/format";
import { aiService, type AiLimits, type AiManagement } from "@/services/aiService";

type Row = (typeof LIMIT_ROWS)[number];

const LimitsDialog = ({
  manage,
  onDone,
  onClose,
}: {
  manage: AiManagement;
  onDone: () => Promise<void>;
  onClose: () => void;
}) => {
  const { busy, runAndConfirm } = useAction();
  const [zone, setZone] = useState(manage.time_zone);
  const [texts, setTexts] = useState(
    () =>
      Object.fromEntries(Object.entries(manage.limits).map(([name, limit]) => [name, limitText(limit)])) as Record<
        keyof AiLimits,
        string
      >,
  );
  const zones = useMemo(
    () =>
      [...new Set([manage.time_zone, "UTC", ...Intl.supportedValuesOf("timeZone")])].map((value) => ({
        value,
        label: value.replace(/_/g, " "),
      })),
    [manage.time_zone],
  );

  const handleSave = async () => {
    const limits = {} as AiLimits;
    for (const name of Object.keys(texts) as (keyof AiLimits)[]) {
      const isTokens = name.endsWith("tokens");
      const limit = readLimit(texts[name], isTokens);
      if (limit === undefined) {
        toast.error(isTokens ? "Enter a whole number of tokens" : "Enter an amount in dollars");
        return;
      }
      limits[name] = limit;
    }
    const isSaved = await runAndConfirm(() => aiService.saveLimits(limits, zone), {
      success: "Limits saved",
      failure: "Couldn't save the limits",
    });
    if (!isSaved) return;
    await onDone();
    onClose();
  };

  return (
    <FormDialog
      title="Edit Limits"
      description="AI stops when one of these is reached. Leave a field empty for no limit."
      confirmText="Save"
      busy={busy}
      size="lg"
      onConfirm={handleSave}
      onClose={onClose}
    >
      {LIMIT_ROWS.map(({ key, label, tokens, cost }) => (
        <fieldset key={key} className="space-y-2">
          <legend className="text-sm font-medium">{label}</legend>
          <div className="grid grid-cols-2 gap-4">
            {[
              { name: tokens, title: "Tokens" },
              { name: cost, title: "Cost ($)" },
            ].map(({ name, title }) => (
              <Field key={name} label={title}>
                <Input
                  type="number"
                  min={0}
                  step={name === cost ? "any" : 1}
                  value={texts[name]}
                  onChange={({ target }) => setTexts((known) => ({ ...known, [name]: target.value }))}
                  placeholder="No limit"
                />
              </Field>
            ))}
          </div>
        </fieldset>
      ))}
      <Field label="Time Zone" hint="A day and a month begin at midnight there.">
        <Combobox value={zone} onChange={setZone} options={zones} />
      </Field>
    </FormDialog>
  );
};

/** How much AI the company and each person can use. */
export const LimitsCard = ({ manage, onDone }: { manage: AiManagement; onDone: () => Promise<void> }) => {
  const [isEditing, setIsEditing] = useState(false);
  const { limits, reached } = manage;
  const show = (row: Row, name: "tokens" | "cost") => {
    const limit = limits[row[name]];
    if (limit === null) return "No limit";
    return (
      <span className="flex flex-wrap items-center gap-2">
        {name === "tokens" ? formatTokens(limit) : formatExactCurrency(limit)}
        {reached.includes(row[name]) && <ToneBadge tone="red">Reached</ToneBadge>}
      </span>
    );
  };
  const columns: SimpleColumn<Row>[] = [
    { header: "Limit", cell: ({ label }) => <span className="font-medium">{label}</span> },
    { header: "Cost", cell: (row) => show(row, "cost") },
    { header: "Tokens", cell: (row) => show(row, "tokens") },
  ];
  return (
    <IconCard
      icon={Gauge}
      title="Limits"
      description="AI stops before a question could pass a limit. Managers are told then, and at 80% of a monthly one."
      action={
        <Button size="sm" variant="outline" onClick={() => setIsEditing(true)}>
          <Pencil />
          Edit
        </Button>
      }
    >
      <SimpleTable columns={columns} rows={LIMIT_ROWS} rowKey={({ key }) => key} />
      {isEditing && <LimitsDialog manage={manage} onDone={onDone} onClose={() => setIsEditing(false)} />}
    </IconCard>
  );
};
