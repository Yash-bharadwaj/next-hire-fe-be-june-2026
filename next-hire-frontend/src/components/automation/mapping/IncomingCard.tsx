import { Copy, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Field } from "@/components/shared/Field";
import { IconButton } from "@/components/shared/IconButton";
import { SectionCard } from "@/components/shared/SectionCard";
import { SimpleTable } from "@/components/shared/SimpleTable";
import { ErrorState } from "@/components/shared/States";
import { ToneBadge } from "@/components/shared/StatusBadge";
import { RowsSkeleton } from "@/components/Skeletons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useConfirm } from "@/hooks/use-confirm";
import { useAction } from "@/hooks/useAction";
import { useApiQuery } from "@/hooks/useApiQuery";
import { formatCount, formatDateTime } from "@/lib/format";
import { templateService, type IncomingAddress } from "@/services/templateService";

type Message = IncomingAddress["messages"][number];

const resultOf = ({ added, updated, unchanged }: Message) =>
  [added && `${added} added`, updated && `${updated} updated`, unchanged && `${unchanged} unchanged`]
    .filter(Boolean)
    .join(", ") || "Nothing could be used";

const problemOf = ({ record, label, text }: Message["problems"][number]) => {
  const reason = text.startsWith(label) ? text : `${label}: ${text}`;
  return record ? `Record ${record}: ${reason}` : text;
};

/** The address where the other system can send its records to by itself, through this mapping. */
export const IncomingCard = ({ templateId }: { templateId: string }) => {
  const {
    data: address,
    loading,
    missing,
    error,
    refresh,
  } = useApiQuery({
    key: ["automations", "incoming", templateId],
    load: () => templateService.getAddress(templateId),
    failureMessage: "Couldn't load the address",
    missingShownByPage: true,
  });
  const { busy, run } = useAction();
  const confirm = useConfirm();

  const handleSwitch = async (isOn: boolean) => {
    const messages = {
      success: isOn ? "The address is open" : "The address is closed",
      failure: "Couldn't change the address",
    };
    if (await run(() => templateService.switchAddress(templateId, isOn), messages)) await refresh();
  };

  const handleReplace = async () => {
    const agreed = await confirm({
      title: "Make a new address?",
      description: "The old one stops working at once. The other system needs the new one to go on.",
      confirmText: "Make new address",
    });
    if (!agreed) return;
    const messages = { success: "New address made", failure: "Couldn't make a new address" };
    if (await run(() => templateService.replaceAddress(templateId), messages)) await refresh();
  };

  const handleCopy = async (url: string) => {
    await navigator.clipboard.writeText(url);
    toast.success("Address copied");
  };

  return (
    <SectionCard
      title={
        <span className="flex flex-wrap items-center gap-2">
          Receive automatically
          {address && (
            <ToneBadge tone={address.is_active ? "green" : "gray"}>{address.is_active ? "Open" : "Closed"}</ToneBadge>
          )}
        </span>
      }
      tone="green"
      action={
        !loading &&
        !missing && (
          <Button variant="outline" size="sm" loading={busy} onClick={() => handleSwitch(!address?.is_active)}>
            {address?.is_active ? "Close it" : address ? "Open it again" : "Get an address"}
          </Button>
        )
      }
      contentClassName="space-y-4"
    >
      {loading ? (
        <RowsSkeleton label="Loading the address" rows={1} />
      ) : missing ? (
        <ErrorState compact message={error} onRetry={refresh} />
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            The other system sends its records here by itself, and this mapping turns them into yours. One record or a
            list, as JSON, with a POST request. Your automations notice them like anything else that is new.
          </p>
          {address && (
            <Field label="Address" hint="Whoever has it can add records in your name, so only give it to that system.">
              <div className="flex gap-2">
                <Input
                  readOnly
                  value={address.url}
                  aria-label="Address"
                  disabled={!address.is_active}
                  onFocus={(event) => event.target.select()}
                />
                <IconButton
                  label="Copy address"
                  icon={Copy}
                  variant="outline"
                  size="icon"
                  disabled={!address.is_active}
                  onClick={() => handleCopy(address.url)}
                />
                <IconButton
                  label="Make a new address"
                  icon={RefreshCw}
                  variant="outline"
                  size="icon"
                  disabled={busy}
                  onClick={handleReplace}
                />
              </div>
            </Field>
          )}
          {address && (
            <SimpleTable
              rows={address.messages}
              rowKey={({ id }) => id}
              emptyText="Nothing has arrived yet."
              columns={[
                { header: "Arrived", cell: ({ created_at }) => formatDateTime(created_at) },
                { header: "Result", cell: resultOf },
                {
                  header: "Problems",
                  cell: ({ problems }) =>
                    problems.length ? (
                      <span className="block max-w-md text-red-700 [overflow-wrap:anywhere]">
                        {problemOf(problems[0])}
                        {problems.length > 1 && `, and ${formatCount(problems.length - 1, "more problem")}`}
                      </span>
                    ) : (
                      "None"
                    ),
                },
              ]}
            />
          )}
        </>
      )}
    </SectionCard>
  );
};
