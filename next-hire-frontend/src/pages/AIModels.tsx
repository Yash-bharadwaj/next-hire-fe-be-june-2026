import { useNavigate, useSearchParams } from "react-router-dom";
import { FeaturesCard } from "@/components/ai/FeaturesCard";
import { HistoryView } from "@/components/ai/HistoryView";
import { ModelsView } from "@/components/ai/ModelsView";
import { UsageView } from "@/components/ai/UsageView";
import { Banner } from "@/components/shared/Banner";
import { PageHeader } from "@/components/shared/PageHeader";
import { ErrorState } from "@/components/shared/States";
import { TableSkeleton } from "@/components/Skeletons";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAi, useRefreshAi } from "@/hooks/useAi";
import { AI_VIEWS, aiViewUrl, formatTokens, type AiView } from "@/lib/ai";
import { formatExactCurrency } from "@/lib/format";
import type { AiSetup } from "@/services/aiService";

const VIEWS: Record<AiView, { label: string; description: string }> = {
  models: { label: "Models", description: "Your company's API keys, the model for each use, and what it may cost" },
  usage: { label: "Usage", description: "What your company's AI was used for, by whom, and what it cost" },
  history: { label: "History", description: "What was changed here, and by whom" },
};

/** What everyone else sees: which AI works for them, and how much of it they used. */
const ReadOnly = ({ ai, onDone }: { ai: AiSetup; onDone: () => Promise<void> }) => {
  const { mine, providers } = ai;
  const limits = [
    mine.cost_limit !== null && formatExactCurrency(mine.cost_limit),
    mine.tokens_limit !== null && `${formatTokens(mine.tokens_limit)} tokens`,
  ].filter(Boolean);
  return (
    <div className="space-y-4">
      <Banner title={providers.length ? `Works with ${providers.map(({ name }) => name).join(" and ")}` : "No AI yet"}>
        <p>
          {providers.length
            ? `You used ${formatTokens(mine.tokens)} tokens today${limits.length ? `. Your limit is ${limits.join(" or ")} a day` : ""}. `
            : ""}
          The owner of your company or an administrator can change this.
        </p>
      </Banner>
      <FeaturesCard features={ai.features} manage={null} onDone={onDone} />
    </div>
  );
};

/** Settings > AI Models: which AI does what for the company, with whose key, and what it may cost. */
const AIModels = () => {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { data: ai, loading, missing, error, refresh } = useAi();
  const refreshAi = useRefreshAi();
  const view = AI_VIEWS.find((known) => known === params.get("view")) ?? "models";
  const manage = ai?.manage;

  return (
    <div className="space-y-4">
      <PageHeader
        title="AI Models"
        description={ai && !manage ? "Which AI works for your company" : VIEWS[view].description}
      />
      {loading && <TableSkeleton label="Loading AI models" />}
      {missing && <ErrorState title="Couldn't load the AI models" message={error} onRetry={refresh} />}
      {ai && !manage && <ReadOnly ai={ai} onDone={refreshAi} />}
      {ai && manage && (
        <Tabs value={view} onValueChange={(next) => navigate(aiViewUrl(next as AiView))}>
          <TabsList>
            {AI_VIEWS.map((known) => (
              <TabsTrigger key={known} value={known}>
                {VIEWS[known].label}
              </TabsTrigger>
            ))}
          </TabsList>
          <TabsContent value="models">
            <ModelsView ai={ai} manage={manage} onDone={refreshAi} />
          </TabsContent>
          <TabsContent value="usage">
            <UsageView />
          </TabsContent>
          <TabsContent value="history">
            <HistoryView />
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
};

export default AIModels;
