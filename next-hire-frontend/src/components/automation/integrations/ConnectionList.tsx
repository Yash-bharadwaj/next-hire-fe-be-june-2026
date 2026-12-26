import { Eye, Pause, Pencil, Play, RefreshCw, Send, Unplug } from "lucide-react";
import { Link } from "react-router-dom";
import { IconButton } from "@/components/shared/IconButton";
import { SectionCard } from "@/components/shared/SectionCard";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import { templateUrls } from "@/lib/automations";
import { formatCount, formatTimeAgo } from "@/lib/format";
import type { Account, Integration } from "@/services/integrationService";
import { IntegrationIcon } from "./IntegrationIcon";

export type AccountAction = "test" | "connect" | "view" | "edit" | "switch" | "remove";

export interface Connected {
  integration: Integration;
  account: Account;
}

interface ConnectionListProps {
  connections: Connected[];
  busy: boolean;
  onAction: (what: AccountAction, connected: Connected) => void;
}

/** What it is, where it goes and how it is used, in one line. */
const summaryOf = ({ integration, account }: Connected) => {
  const lastUsed = account.last_used && `Last used ${formatTimeAgo(account.last_used).toLowerCase()}`;
  // The app itself uses its services too, so only events are counted.
  if (integration.by === "server")
    return [integration.description.replace(/\.$/, ""), lastUsed].filter(Boolean).join(" · ");
  return [
    // A system of their own is named like its connection, so what it can do says more.
    integration.category === "own" ? integration.description : account.name !== integration.name && integration.name,
    account.address,
    lastUsed || "Not used yet",
    integration.by === "address" &&
      (account.used_by.length ? formatCount(account.used_by.length, "event") : "Not in use"),
  ]
    .filter(Boolean)
    .join(" · ");
};

const Figures = ({ integration, account: { worked, failed } }: Connected) => {
  const total = worked + failed;
  if (integration.by === "account") {
    return <p className="text-xs tabular-nums text-muted-foreground">{formatCount(worked, "interview")} in 30 days</p>;
  }
  if (integration.by === "link") {
    return <p className="text-xs tabular-nums text-muted-foreground">{formatCount(worked, "upcoming interview")}</p>;
  }
  if (!total) {
    return (
      <p className="text-xs text-muted-foreground">
        {integration.by === "server" ? "Not used in events yet" : "No messages in 30 days"}
      </p>
    );
  }
  return (
    <p className="text-xs tabular-nums text-muted-foreground">
      <span className="text-sm font-medium text-foreground">{total.toLocaleString()}</span> in 30 days,{" "}
      {Math.floor((worked / total) * 100)}% worked
    </p>
  );
};

const ConnectionRow = ({
  connected,
  busy,
  onAction,
}: Omit<ConnectionListProps, "connections"> & { connected: Connected }) => {
  const { integration, account } = connected;
  const { name, state, problem, is_paused, id } = account;
  const act = (what: AccountAction) => () => onAction(what, connected);
  return (
    <li className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2 py-3 lg:grid-cols-[auto_minmax(0,1fr)_11rem_9rem_9rem]">
      <IntegrationIcon icon={integration.icon} tone={integration.tone} />
      <div className="min-w-0">
        <p className="truncate text-sm font-medium text-foreground">{name}</p>
        <p className="truncate text-xs text-muted-foreground">{summaryOf(connected)}</p>
        {problem && (
          <p className="mt-1 text-xs text-red-700">
            {problem.title}. {problem.advice}
          </p>
        )}
      </div>
      <div className="col-start-2 lg:col-start-auto">
        <Figures {...connected} />
      </div>
      <div className="col-start-2 flex items-center justify-between gap-2 lg:contents">
        <div>
          <StatusBadge kind="connection" value={state} />
        </div>
        <div className="flex justify-end gap-1">
          {integration.by === "account" && problem && (
            <IconButton label="Connect Again" icon={RefreshCw} disabled={busy} onClick={act("connect")} />
          )}
          {integration.by === "link" && (
            <>
              <IconButton label="View Address" icon={Eye} onClick={act("view")} />
              <IconButton label="Turn Off" icon={Unplug} danger disabled={busy} onClick={act("remove")} />
            </>
          )}
          {integration.test && <IconButton label="Check Connection" icon={Send} onClick={act("test")} />}
          {integration.by === "account" && (
            <IconButton label="Disconnect" icon={Unplug} danger disabled={busy} onClick={act("remove")} />
          )}
          {integration.by === "mapping" && (
            <Button size="sm" variant="ghost" asChild>
              <Link to={templateUrls.edit("import", id!)}>View Mapping</Link>
            </Button>
          )}
          {integration.by === "address" && id && (
            <>
              <IconButton label="Edit" icon={Pencil} onClick={act("edit")} />
              <IconButton
                label={is_paused ? "Turn On" : "Pause"}
                icon={is_paused ? Play : Pause}
                disabled={busy}
                onClick={act("switch")}
              />
              <IconButton label="Disconnect" icon={Unplug} danger disabled={busy} onClick={act("remove")} />
            </>
          )}
        </div>
      </div>
    </li>
  );
};

/** Everything that is connected, one line each, however many there are of the same kind. */
export const ConnectionList = ({ connections, busy, onAction }: ConnectionListProps) => (
  <SectionCard title="Your Connections">
    <ul className="-my-3 divide-y">
      {connections.map((connected) => (
        <ConnectionRow
          key={`${connected.integration.key}-${connected.account.id}`}
          connected={connected}
          busy={busy}
          onAction={onAction}
        />
      ))}
    </ul>
  </SectionCard>
);
