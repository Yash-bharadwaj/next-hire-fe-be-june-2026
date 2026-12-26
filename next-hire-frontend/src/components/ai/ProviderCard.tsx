import { KeyRound, ListChecks, Plus, RefreshCw, Trash2 } from "lucide-react";
import { RowActionsTrigger } from "@/components/ActionsMenuTrigger";
import { IntegrationIcon } from "@/components/automation/integrations/IntegrationIcon";
import { ToneBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { formatCount, formatTimeAgo } from "@/lib/format";
import type { AiProvider } from "@/services/aiService";

/** How a provider looks, the same as an integration. */
export const ProviderIcon = ({ provider }: { provider: string }) => (
  <IntegrationIcon integration={{ key: provider, icon: "sparkles", tone: "blue" }} />
);

const stateOf = ({ source, problem }: AiProvider) => {
  if (problem) return { tone: "red", label: "Needs Attention" } as const;
  if (source === "own") return { tone: "green", label: "Connected" } as const;
  return source === "ours" ? ({ tone: "blue", label: "Ready to Use" } as const) : null;
};

interface ProviderCardProps {
  provider: AiProvider;
  /** Whether this is the company that runs the app, whose own key is on the server. */
  isHost: boolean;
  busy: boolean;
  onAddKey: () => void;
  onRemoveKey: () => void;
  onLoadModels: () => void;
  onShowModels: () => void;
}

/** One provider of AI models, with the company's key for it. */
export const ProviderCard = ({
  provider,
  isHost,
  busy,
  onAddKey,
  onRemoveKey,
  onLoadModels,
  onShowModels,
}: ProviderCardProps) => {
  const { name, source, hint, problem, added_by, checked_at, models, can_search } = provider;
  const state = stateOf(provider);
  return (
    <Card className="border border-border shadow-sm">
      <CardContent className="flex h-full flex-col gap-3 p-4">
        <div className="flex items-start gap-3">
          <ProviderIcon provider={provider.key} />
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-medium text-foreground">{name}</h3>
              {state && <ToneBadge tone={state.tone}>{state.label}</ToneBadge>}
            </div>
            {source === "own" && (
              <p className="text-xs text-muted-foreground">
                Key ending in {hint}
                {added_by && `, added by ${added_by}`}
              </p>
            )}
            {source === "ours" && (
              <p className="text-xs text-muted-foreground">
                {isHost ? "Uses the key on the server" : "Uses the key of The Next Hire"} until you add one here.
              </p>
            )}
            {!source && (
              <p className="text-xs text-muted-foreground">
                {can_search ? "Reads, writes, scores and finds matching candidates." : "Reads, writes and scores."}
              </p>
            )}
          </div>
          {source && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <RowActionsTrigger label={`Actions for ${name}`} disabled={busy} />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={onLoadModels}>
                  <RefreshCw />
                  Check Key and Load Models
                </DropdownMenuItem>
                <DropdownMenuItem onClick={onAddKey}>
                  <KeyRound />
                  {source === "own" ? "Replace Key" : "Add Key"}
                </DropdownMenuItem>
                {source === "own" && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem className="text-red-600" onClick={onRemoveKey}>
                      <Trash2 />
                      Remove Key
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
        {problem && (
          <p role="alert" className="text-xs text-red-600">
            {problem.title}.
          </p>
        )}
        <div className="mt-auto flex min-h-8 items-center justify-between gap-2">
          <p className="text-xs text-muted-foreground">{checked_at && `Checked ${formatTimeAgo(checked_at)}`}</p>
          {source ? (
            <Button size="sm" variant="outline" onClick={onShowModels} disabled={busy} loading={busy}>
              {!busy && <ListChecks />}
              {formatCount(models, "model")}
            </Button>
          ) : (
            <Button size="sm" variant="outline" onClick={onAddKey}>
              <Plus />
              Add Key
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
};
