import {
  Contact,
  Hash,
  Inbox,
  Mail,
  MessageSquareText,
  Network,
  Pause,
  Pencil,
  Play,
  Plug,
  Plus,
  Send,
  Sparkles,
  Unplug,
  Users,
  Webhook,
  Workflow,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { Link } from "react-router-dom";
import { Fact } from "@/components/shared/Facts";
import { IconButton } from "@/components/shared/IconButton";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { formatCount, formatDuration, formatTimeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Account, Integration } from "@/services/integrationService";

/** The server names the icon and the colour. One that is new there gets the plug until it is added here. */
const ICONS: Record<string, LucideIcon> = {
  zap: Zap,
  workflow: Workflow,
  network: Network,
  webhook: Webhook,
  inbox: Inbox,
  sparkles: Sparkles,
  mail: Mail,
  plug: Plug,
  hash: Hash,
  users: Users,
  message: MessageSquareText,
  contact: Contact,
};
const TONES: Record<string, string> = {
  orange: "bg-orange-100 text-orange-600",
  purple: "bg-purple-100 text-purple-600",
  red: "bg-red-100 text-red-600",
  blue: "bg-blue-100 text-blue-600",
  green: "bg-green-100 text-green-600",
};

const MAPPINGS = "/dashboard/settings?tab=mapping-builder";

export type AccountAction = "test" | "edit" | "switch" | "remove";

interface IntegrationCardProps {
  integration: Integration;
  busy: boolean;
  /** Left out for a system that has a card of its own already. */
  onConnect?: () => void;
  onAction: (what: AccountAction, account: Account) => void;
}

const AccountRow = ({
  account,
  integration,
  busy,
  onAction,
}: Omit<IntegrationCardProps, "onConnect"> & { account: Account }) => {
  const { id, name, address, state, problem, is_paused, last_used, used_by } = account;
  const act = (what: AccountAction) => () => onAction(what, account);
  return (
    <li className="space-y-1 rounded-md border bg-background/60 p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="min-w-0 truncate text-sm font-medium" title={name}>
          {name}
        </p>
        <StatusBadge kind="connection" value={state} className="shrink-0" />
      </div>
      <p className="truncate text-xs text-muted-foreground">
        {[
          address,
          last_used ? `Last used ${formatTimeAgo(last_used).toLowerCase()}` : "Not used yet",
          integration.by === "address" &&
            (used_by.length ? formatCount(used_by.length, "automation") : "No event binding"),
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
      {problem && (
        <p className="text-xs text-red-700">
          {problem.title}. {problem.advice}
        </p>
      )}
      {integration.by === "address" && id && (
        <div className="flex justify-end gap-1">
          <IconButton label="Check connection" icon={Send} onClick={act("test")} />
          <IconButton label="Edit" icon={Pencil} onClick={act("edit")} />
          <IconButton
            label={is_paused ? "Turn on" : "Pause"}
            icon={is_paused ? Play : Pause}
            disabled={busy}
            onClick={act("switch")}
          />
          <IconButton label="Disconnect" icon={Unplug} danger disabled={busy} onClick={act("remove")} />
        </div>
      )}
    </li>
  );
};

/** One system with what is connected to it, how that is doing, and what can be done. */
export const IntegrationCard = ({ integration, busy, onConnect, onAction }: IntegrationCardProps) => {
  const { name, description, icon, tone, by, accounts, saved_minutes } = integration;
  const Icon = ICONS[icon] ?? Plug;
  const [service] = accounts;
  const worked = accounts.reduce((sum, one) => sum + one.worked, 0);
  const failed = accounts.reduce((sum, one) => sum + one.failed, 0);
  const total = worked + failed;
  return (
    <Card className="flex flex-col border border-border shadow-sm transition-colors duration-200 hover:border-input hover:shadow-md">
      <CardContent className="flex flex-1 flex-col gap-4 p-4">
        <div className="flex items-start gap-3">
          <div className={cn("rounded-lg p-2", TONES[tone] ?? "bg-muted text-foreground")}>
            <Icon className="size-5" aria-hidden />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-medium text-foreground">{name}</h3>
              {by === "server" && <StatusBadge kind="connection" value={service.state} />}
              {by !== "server" && !accounts.length && <StatusBadge kind="setup" value="disconnected" />}
            </div>
            <p className="mt-1 text-sm text-muted-foreground">{description}</p>
          </div>
        </div>

        {by !== "server" && accounts.length > 0 && (
          <ul className="space-y-2">
            {accounts.map((account) => (
              <AccountRow
                key={account.id}
                account={account}
                integration={integration}
                busy={busy}
                onAction={onAction}
              />
            ))}
          </ul>
        )}
        {by === "server" && service.state === "off" && (
          <p className="text-sm text-muted-foreground">{integration.steps.join(" ")}</p>
        )}

        {total > 0 && (
          <div className="grid grid-cols-3 gap-2">
            <Fact label="Last 30 days">{total.toLocaleString()}</Fact>
            <Fact label="Worked">{Math.floor((worked / total) * 100)}%</Fact>
            <Fact label="Time saved">{saved_minutes ? formatDuration(saved_minutes) : undefined}</Fact>
          </div>
        )}

        <div className="mt-auto flex justify-end">
          {by === "address" && onConnect && (
            <Button size="sm" variant={accounts.length ? "outline" : "default"} onClick={onConnect}>
              {accounts.length ? <Plus /> : <Plug />}
              {accounts.length ? "Add another" : "Connect"}
            </Button>
          )}
          {by === "mapping" && (
            <Button size="sm" variant={accounts.length ? "outline" : "default"} asChild>
              <Link to={MAPPINGS}>
                {accounts.length ? <Pencil /> : <Plug />}
                {accounts.length ? "Open the mappings" : "Connect"}
              </Link>
            </Button>
          )}
          {by === "server" && service.state !== "off" && (
            <Button size="sm" variant="outline" onClick={() => onAction("test", service)}>
              <Send />
              Check connection
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
};
