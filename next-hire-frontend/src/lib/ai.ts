import { formatExactCurrency } from "@/lib/format";
import type { AiChoice, AiLimits, AiModel, AiProvider } from "@/services/aiService";

export const AI_MODELS_URL = "/dashboard/settings?tab=ai-models";

export const AI_VIEWS = ["models", "usage", "history"] as const;
export type AiView = (typeof AI_VIEWS)[number];
export const aiViewUrl = (view: AiView) => (view === "models" ? AI_MODELS_URL : `${AI_MODELS_URL}&view=${view}`);

const COMPACT = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });

/** "850", "12.4K" or "1.2M" */
export const formatTokens = (tokens: number) =>
  tokens < 10_000 ? tokens.toLocaleString("en-US") : COMPACT.format(tokens);

/** Stands for no backup in a list of models, because it can't be the name of one. */
export const NO_BACKUP = "none";

type Costs = Pick<AiChoice, "costs">;

/** What a thousand of each of these uses cost together, for the models that can do them all. */
export const costOfAll = (choices: Costs[]): Costs => {
  const costs: Costs["costs"] = {};
  for (const id of Object.keys(choices[0]?.costs ?? {})) {
    const amounts = choices.map((choice) => choice.costs[id] ?? null);
    costs[id] = amounts.includes(null) ? null : amounts.reduce((sum: number, one) => sum + (one ?? 0), 0);
  }
  return { costs };
};

const byCost =
  ({ costs }: Costs) =>
  (one: AiModel, other: AiModel) =>
    (costs[one.id] ?? Infinity) - (costs[other.id] ?? Infinity) || one.label.localeCompare(other.label);

/**
 * The models that can do this work, each with what a thousand pieces of it cost.
 * The cheapest come first, and those that the app knows before all others. One that is chosen but no longer offered stays in the
 * list, so that the form shows what is really set.
 */
export const modelOptions = (choice: Costs, models: AiModel[], providers: AiProvider[], chosen: (string | null)[]) => {
  const usable = models.filter(({ id, price }) => id in choice.costs && price);
  const sorted = [
    ...usable.filter(({ is_known }) => is_known).sort(byCost(choice)),
    ...usable.filter(({ is_known }) => !is_known).sort(byCost(choice)),
  ];
  const several = new Set(sorted.map(({ provider }) => provider)).size > 1;
  const nameOf = (key: string) => providers.find((one) => one.key === key)?.name ?? key;
  const options = sorted.map(({ id, label, provider }) => ({
    value: id,
    label: [
      several ? `${label} (${nameOf(provider)})` : label,
      choice.costs[id] !== null && formatExactCurrency(choice.costs[id] ?? 0),
    ]
      .filter(Boolean)
      .join(" · "),
  }));
  const gone = [...new Set(chosen)].filter((id): id is string => !!id && !sorted.some((model) => model.id === id));
  return [...options, ...gone.map((id) => ({ value: id, label: `${id.slice(id.indexOf("/") + 1)} (not available)` }))];
};

/** What is written in a box for a limit: nothing for none. */
export const limitText = (limit: number | null) => (limit === null ? "" : String(limit));

/** The other way round. Undefined when it isn't a limit. */
export const readLimit = (text: string, isWhole: boolean): number | null | undefined => {
  if (!text.trim()) return null;
  const limit = Number(text);
  return Number.isFinite(limit) && limit >= 0 && (!isWhole || Number.isInteger(limit)) ? limit : undefined;
};

export const LIMIT_ROWS: { key: string; label: string; tokens: keyof AiLimits; cost: keyof AiLimits }[] = [
  { key: "month", label: "Company per Month", tokens: "month_tokens", cost: "month_cost" },
  { key: "day", label: "Company per Day", tokens: "day_tokens", cost: "day_cost" },
  { key: "person", label: "Each Person per Day", tokens: "person_tokens", cost: "person_cost" },
];

/** The last 13 months, the newest first, as the server keeps them. */
export const usageMonths = (now = new Date()) =>
  Array.from({ length: 13 }, (_, ago) => {
    const month = new Date(Date.UTC(now.getFullYear(), now.getMonth() - ago, 1));
    return {
      value: month.toISOString().slice(0, 7),
      label: month.toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" }),
    };
  });
