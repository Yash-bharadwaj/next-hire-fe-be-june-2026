import { useState } from "react";
import { AlertTriangle, Clock, Plug, Plus, Send } from "lucide-react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ConnectionDialog } from "@/components/automation/ConnectionDialog";
import {
  ConnectionList,
  type AccountAction,
  type Connected,
} from "@/components/automation/integrations/ConnectionList";
import { IntegrationCard } from "@/components/automation/integrations/IntegrationCard";
import { SystemEditor } from "@/components/automation/integrations/SystemEditor";
import { TestDialog } from "@/components/automation/integrations/TestDialog";
import { CardListSkeleton } from "@/components/Skeletons";
import { ALL, FilterBar } from "@/components/shared/FilterBar";
import { PageHeader } from "@/components/shared/PageHeader";
import { StatCardGrid } from "@/components/shared/StatCard";
import { EmptyState, ErrorState } from "@/components/shared/States";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/hooks/use-confirm";
import { useAction } from "@/hooks/useAction";
import { useConnections, useIntegrations } from "@/hooks/useAutomations";
import { integrationUrls } from "@/lib/automations";
import { formatDuration, formatExactCurrency } from "@/lib/format";
import { automationService, type Connection } from "@/services/automationService";
import type { Account, Integration } from "@/services/integrationService";

/** What is open on top of the page. */
type Open =
  | { what: "connect"; integration: Integration }
  | { what: "edit"; integration: Integration; connection: Connection }
  | { what: "test"; integration: Integration; account: Pick<Account, "id" | "name"> };

const STATES = [
  { value: "connected", label: "Connected" },
  { value: "attention", label: "Needs Attention" },
  { value: "untested", label: "Not Used Yet" },
  { value: "off", label: "Off" },
  { value: "none", label: "Not Connected" },
];

/** Described by the person, on a page of its own. */
const isOwn = ({ category }: Integration) => category === "own";

const sumOf = (numbers: number[]) => numbers.reduce((sum, one) => sum + one, 0);

/** All integrations: what the app is connected to, how that is doing, and a real test of each. */
const IntegrationList = () => {
  const navigate = useNavigate();
  const { data, loading, error, refresh } = useIntegrations();
  const connections = useConnections();
  const { busy, run, runAndConfirm } = useAction();
  const confirm = useConfirm();
  const [open, setOpen] = useState<Open>();
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState(ALL);
  const [state, setState] = useState(ALL);

  const integrations = data?.integrations ?? [];
  const words = search.trim().toLowerCase();
  const fits = (one: Integration, ...more: string[]) =>
    (category === ALL || one.category === category) &&
    [one.name, one.description, ...more].join(" ").toLowerCase().includes(words);
  const connected = integrations.flatMap((integration) =>
    integration.accounts
      // A service of the app that isn't set up is only something that can be connected.
      .filter((account) => account.id || account.state !== "off")
      .filter((account) => fits(integration, account.name) && (state === ALL || account.state === state))
      .map((account) => ({ integration, account })),
  );
  const available = integrations.filter((one) => {
    const isSetUp = one.accounts.some((account) => account.id || account.state !== "off");
    // These are only in the list: there is just one of each.
    if (isSetUp && (one.by === "server" || isOwn(one))) return false;
    return fits(one) && (state === ALL || (state === "none" && !isSetUp));
  });
  const accounts = integrations.flatMap((one) => one.accounts);
  const count = (wanted: Account["state"]) => accounts.filter((one) => one.state === wanted).length;
  const messages = sumOf(accounts.map(({ worked, failed }) => worked + failed));
  const savedCost = integrations.some(({ saved_cost }) => saved_cost !== null)
    ? sumOf(integrations.map(({ saved_cost }) => saved_cost ?? 0))
    : null;

  const reload = async () => {
    await Promise.all([refresh(), connections.refresh()]);
  };
  const clear = () => {
    setSearch("");
    setCategory(ALL);
    setState(ALL);
  };

  const handleSwitch = async ({ id, is_paused }: Account) => {
    const done = is_paused
      ? await run(() => automationService.resumeConnection(id!), {
          success: (text: string) => text,
          failure: "Couldn't turn the connection on",
        })
      : await runAndConfirm(() => automationService.pauseConnection(id!), {
          success: "Paused. New messages wait until you turn it on.",
          failure: "Couldn't pause the connection",
        });
    if (done) await reload();
  };

  const handleRemove = async ({ id, name }: Account) => {
    const agreed = await confirm({
      title: `Disconnect ${name}?`,
      description: "Its address and key are deleted here. This action cannot be undone.",
      confirmText: "Disconnect",
      variant: "destructive",
    });
    if (!agreed) return;
    const messages = { success: "Disconnected", failure: "Couldn't disconnect it" };
    if (await runAndConfirm(() => automationService.removeConnection(id!), messages)) await reload();
  };

  const edit = (integration: Integration, id: string | null) => {
    if (isOwn(integration) && id) return navigate(integrationUrls.edit(id));
    const connection = connections.data?.find((one) => one.id === id);
    if (connection) setOpen({ what: "edit", integration, connection });
  };

  const connect = (integration: Integration) =>
    isOwn(integration) ? navigate(integrationUrls.create) : setOpen({ what: "connect", integration });

  const handleAction = (what: AccountAction, { integration, account }: Connected) => {
    if (what === "test") setOpen({ what, integration, account });
    if (what === "edit") edit(integration, account.id);
    if (what === "switch") void handleSwitch(account);
    if (what === "remove") void handleRemove(account);
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Integrations"
        description="Connect the tools your team already uses, or any other system"
        actions={
          <Button asChild>
            <Link to={integrationUrls.create}>
              <Plus />
              Create Integration
            </Link>
          </Button>
        }
      />
      {!data && !loading ? (
        <ErrorState message={error} onRetry={refresh} />
      ) : (
        <>
          <StatCardGrid
            loading={loading}
            cards={[
              { title: "Connected", value: count("connected"), icon: Plug, tone: "green" },
              { title: "Needs Attention", value: count("attention"), icon: AlertTriangle, tone: "red" },
              { title: "Messages, 30 Days", value: messages.toLocaleString(), icon: Send, tone: "blue" },
              {
                title: "Time Saved, Estimate",
                value: formatDuration(sumOf(integrations.map(({ saved_minutes }) => saved_minutes ?? 0))) || "0 min",
                hint: savedCost === null ? undefined : formatExactCurrency(savedCost),
                icon: Clock,
                tone: "purple",
              },
            ]}
          />
          <FilterBar
            search={{ value: search, onChange: setSearch, placeholder: "Search by name..." }}
            filters={[
              {
                label: "Category",
                allLabel: "All Categories",
                value: category,
                onChange: setCategory,
                options: (data?.categories ?? []).map(({ key, label }) => ({ value: key, label })),
                className: "sm:w-56",
              },
              { label: "State", allLabel: "All States", value: state, onChange: setState, options: STATES },
            ]}
            onClear={clear}
          />
          {loading ? (
            <CardListSkeleton label="Loading integrations" />
          ) : connected.length + available.length === 0 ? (
            <EmptyState title="No integration fits" description="Try another word or filter." />
          ) : (
            <>
              {connected.length > 0 && <ConnectionList connections={connected} busy={busy} onAction={handleAction} />}
              {available.length > 0 && (
                <section aria-labelledby="available" className="space-y-3">
                  <h2 id="available" className="text-base font-semibold text-foreground">
                    Available Integrations
                  </h2>
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                    {available.map((integration) => (
                      <IntegrationCard
                        key={integration.key}
                        integration={integration}
                        onConnect={() => connect(integration)}
                      />
                    ))}
                  </div>
                </section>
              )}
            </>
          )}
        </>
      )}

      {(open?.what === "connect" || open?.what === "edit") && (
        <ConnectionDialog
          integration={open.integration}
          connection={open.what === "edit" ? open.connection : undefined}
          onSaved={(account) => {
            // The test is the last step of connecting.
            setOpen({ what: "test", integration: open.integration, account });
            void reload();
          }}
          onClose={() => setOpen(undefined)}
        />
      )}
      {open?.what === "test" && (
        <TestDialog
          test={open.integration.test}
          service={open.integration.key}
          operations={
            connections.data?.find(({ id }) => id === open.account.id)?.operations ?? open.integration.operations
          }
          account={open.account}
          onTested={() => void reload()}
          onEdit={open.account.id ? () => edit(open.integration, open.account.id) : undefined}
          onClose={() => setOpen(undefined)}
        />
      )}
    </div>
  );
};

/** Settings > Integrations. */
const Integrations = () => {
  const [params] = useSearchParams();
  const system = params.get("system");
  return system ? <SystemEditor key={system} id={system} /> : <IntegrationList />;
};

export default Integrations;
