import { SectionCard } from "@/components/shared/SectionCard";
import { SimpleTable } from "@/components/shared/SimpleTable";
import { ErrorState } from "@/components/shared/States";
import { RowsSkeleton } from "@/components/Skeletons";
import { useApiQuery } from "@/hooks/useApiQuery";
import { formatCount, formatDateTime } from "@/lib/format";
import { inCounts } from "@/lib/mappings";
import type { Catalogue } from "@/services/automationService";
import { templateService, type Incoming } from "@/services/templateService";
import { AddressCard } from "./AddressCard";
import { FetchCard } from "./FetchCard";

type Message = Incoming["messages"][number];

const problemOf = ({ record, label, text }: Message["problems"][number]) => {
  const reason = text.startsWith(label) ? text : `${label}: ${text}`;
  return record ? `Record ${record}: ${reason}` : text;
};

interface IncomingCardsProps {
  templateId: string;
  catalogue: Catalogue;
}

/** How new records get into this mapping by themselves, and what came. */
export const IncomingCards = ({ templateId, catalogue }: IncomingCardsProps) => {
  const { data, missing, error, refresh } = useApiQuery({
    key: ["automations", "incoming", templateId],
    load: () => templateService.getIncoming(templateId),
    // The first one comes a moment after it is turned on.
    refreshEvery: (incoming) => !!incoming?.fetch?.is_active && !incoming.fetch.last && 2000,
    failureMessage: "Couldn't load how records come in",
    missingShownByPage: true,
  });
  if (missing) return <ErrorState message={error} onRetry={refresh} />;
  if (!data) return <RowsSkeleton label="Loading how records come in" rows={2} />;
  const { address, fetch, messages } = data;
  return (
    <>
      <FetchCard templateId={templateId} fetch={fetch} catalogue={catalogue} onChanged={refresh} />
      <AddressCard templateId={templateId} address={address} onChanged={refresh} />
      {(address?.is_active || fetch || messages.length > 0) && (
        <SectionCard title="Import History" tone="blue">
          <SimpleTable
            rows={messages}
            rowKey={({ id }) => id}
            emptyText="Nothing new has come yet."
            columns={[
              { header: "Arrived", cell: ({ created_at }) => formatDateTime(created_at) },
              { header: "Result", cell: (message) => inCounts(message) || "Nothing could be used" },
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
        </SectionCard>
      )}
    </>
  );
};
