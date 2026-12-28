import { useState } from "react";
import { Coins, UsersRound, WholeWord } from "lucide-react";
import { toast } from "sonner";
import { Banner } from "@/components/shared/Banner";
import { StatCardGrid, type StatCardData } from "@/components/shared/StatCard";
import { getErrorMessage } from "@/lib/errors";
import { formatTokens } from "@/lib/ai";
import { formatCount, formatExactCurrency } from "@/lib/format";
import { aiService, type AiManagement, type AiProvider, type AiSetup } from "@/services/aiService";
import { DefaultsDialog } from "./DefaultsDialog";
import { FeaturesCard } from "./FeaturesCard";
import { KeyDialog, RemoveKeyDialog } from "./KeyDialog";
import { LimitsCard } from "./LimitsCard";
import { ModelsDialog } from "./ModelsDialog";
import { ProviderCard } from "./ProviderCard";

const share = (used: number, limit: number | null, of = "the limit") =>
  limit ? { value: (used / limit) * 100, label: `${Math.round((used / limit) * 100)}% of ${of}` } : undefined;

const cardsFor = ({ used, limits, search_data, our_key_limit, is_our_key_used_up }: AiManagement): StatCardData[] => [
  {
    title: "Cost This Month",
    value: formatExactCurrency(used.month_cost ?? 0),
    progress: share(used.month_cost ?? 0, limits.month_cost),
    icon: Coins,
    tone: "green",
  },
  {
    title: "Tokens This Month",
    value: formatTokens(used.month_tokens ?? 0),
    progress: share(used.month_tokens ?? 0, limits.month_tokens),
    icon: WholeWord,
    tone: "blue",
  },
  search_data
    ? {
        title: "Candidates Ready for Matching",
        value: search_data.ready.toLocaleString("en-US"),
        hint: `of ${search_data.total.toLocaleString("en-US")}`,
        progress:
          search_data.ready < search_data.total ? share(search_data.ready, search_data.total, "all") : undefined,
        icon: UsersRound,
        tone: "purple",
      }
    : {
        title: "Candidates Ready for Matching",
        value: "–",
        hint: "needs a model",
        icon: UsersRound,
        tone: "purple",
      },
  ...(our_key_limit === null
    ? []
    : [
        {
          title: "Included by The Next Hire",
          value: formatExactCurrency(used.our_key),
          hint: `of ${formatExactCurrency(our_key_limit)}${is_our_key_used_up ? ", used up" : ""}`,
          icon: Coins,
          tone: "amber",
        } satisfies StatCardData,
      ]),
];

/** Those with a price first, because they can be used right away. */
const modelsOf = ({ models }: AiManagement, provider: string) =>
  models
    .filter((model) => model.provider === provider)
    .sort((one, other) => Number(!!other.price) - Number(!!one.price) || one.label.localeCompare(other.label));

type Open = { what: "key" | "remove" | "models"; provider: AiProvider } | { what: "defaults" };

interface ModelsViewProps {
  ai: AiSetup;
  manage: AiManagement;
  onDone: () => Promise<void>;
}

/** The keys, the model for each use, and the limits: all that a manager can change. */
export const ModelsView = ({ ai, manage, onDone }: ModelsViewProps) => {
  const [open, setOpen] = useState<Open>();
  const [loading, setLoading] = useState<string>();
  const { providers } = manage;
  const hasKey = providers.some(({ source }) => source);
  const close = () => setOpen(undefined);
  // What is open shows the newest state, also after something in it was saved.
  const shown = open && "provider" in open ? providers.find(({ key }) => key === open.provider.key) : undefined;

  const handleLoadModels = async (provider: AiProvider) => {
    setLoading(provider.key);
    try {
      const { problem, count } = await aiService.loadModels(provider.key);
      if (problem) toast.error(`${problem.title}. ${problem.advice}`);
      else toast.success(`The key works. ${formatCount(count, "model")} loaded.`);
    } catch (error) {
      toast.error(getErrorMessage(error, "Couldn't load the models"));
    } finally {
      setLoading(undefined);
    }
    await onDone();
  };

  return (
    <div className="space-y-4">
      {!hasKey && (
        <Banner title="Add an API key to use AI">
          <p>
            Choose a provider below and paste your company's key. You then choose the default model and its backup, and
            can change them at any time. The provider bills your company directly.
          </p>
        </Banner>
      )}
      <StatCardGrid cards={cardsFor(manage)} />
      <section className="space-y-2">
        <h2 className="text-base font-semibold">AI Providers</h2>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {providers.map((provider) => (
            <ProviderCard
              key={provider.key}
              provider={provider}
              isHost={ai.company.is_host}
              busy={loading === provider.key}
              onAddKey={() => setOpen({ what: "key", provider })}
              onRemoveKey={() => setOpen({ what: "remove", provider })}
              onLoadModels={() => handleLoadModels(provider)}
              onShowModels={() => setOpen({ what: "models", provider })}
            />
          ))}
        </div>
      </section>
      <FeaturesCard
        features={ai.features}
        manage={manage}
        onDone={onDone}
        onChooseDefaults={() => setOpen({ what: "defaults" })}
      />
      <LimitsCard manage={manage} onDone={onDone} />
      {open?.what === "key" && shown && (
        <KeyDialog provider={shown} onDone={onDone} onClose={close} onAdded={() => setOpen({ what: "defaults" })} />
      )}
      {open?.what === "defaults" && (
        <DefaultsDialog features={ai.features} manage={manage} onDone={onDone} onClose={close} />
      )}
      {open?.what === "remove" && shown && (
        <RemoveKeyDialog provider={shown} features={ai.features} onDone={onDone} onClose={close} />
      )}
      {open?.what === "models" && shown && (
        <ModelsDialog provider={shown} models={modelsOf(manage, shown.key)} onDone={onDone} onClose={close} />
      )}
    </div>
  );
};
