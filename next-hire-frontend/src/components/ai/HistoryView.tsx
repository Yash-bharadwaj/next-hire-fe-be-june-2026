import { TableSkeleton } from "@/components/Skeletons";
import { SectionCard } from "@/components/shared/SectionCard";
import { SimpleTable, type SimpleColumn } from "@/components/shared/SimpleTable";
import { ErrorState } from "@/components/shared/States";
import { useAiChanges } from "@/hooks/useAi";
import { capitalize, formatDateTime } from "@/lib/format";
import type { AiChange } from "@/services/aiService";

const COLUMNS: SimpleColumn<AiChange>[] = [
  { header: "When", cell: ({ created_at }) => formatDateTime(created_at), className: "whitespace-nowrap" },
  { header: "Who", cell: ({ actor_name }) => <span className="font-medium">{actor_name}</span> },
  { header: "What", cell: ({ text }) => capitalize(text) },
];

/** What was changed about the company's AI, and by whom. */
export const HistoryView = () => {
  const { data: changes, loading, missing, error, refresh } = useAiChanges();
  if (loading) return <TableSkeleton label="Loading history" />;
  if (missing) return <ErrorState title="Couldn't load the history" message={error} onRetry={refresh} />;
  return (
    <SectionCard title="Changes">
      <SimpleTable columns={COLUMNS} rows={changes ?? []} rowKey={({ id }) => id} emptyText="Nothing was changed yet" />
    </SectionCard>
  );
};
