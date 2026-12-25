import { useState } from "react";
import { AlertTriangle, Clock, Plug, Plus, Send } from "lucide-react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ConnectionDialog } from "@/components/automation/ConnectionDialog";
import { IntegrationCard, type AccountAction } from "@/components/automation/integrations/IntegrationCard";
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
  { value: "attention", label: "Needs attention" },
  { value: "none", label: "Not connected" },
];

const hasState = ({ accounts }: Integration, state: string) =>
  state === "none"
    ? accounts.every((account) => account.state === "off")
    : accounts.some((account) => account.state === state);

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
  const shown = integrations.filter(
    (one) =>
      (category === ALL || one.category === category) &&
      (state === ALL || hasState(one, state)) &&
      `${one.name} ${one.description}`.toLowerCase().includes(words),
  );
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

  const connectOf = (integration: Integration) => {
    if (!isOwn(integration)) return () => setOpen({ what: "connect", integration });
    return integration.accounts.length ? undefined : () => navigate(integrationUrls.create);
  };

  const handleAction = (integration: Integration) => (what: AccountAction, account: Account) => {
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
              Your own integration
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
              { title: "Needs attention", value: count("attention"), icon: AlertTriangle, tone: "red" },
              { title: "Messages, 30 days", value: messages.toLocaleString(), icon: Send, tone: "blue" },
              {
                title: "Time saved, estimate",
                value: formatDuration(sumOf(integrations.map(({ saved_minutes }) => saved_minutes ?? 0))) || "0 min",
                hint: savedCost === null ? undefined : formatExactCurrency(savedCost),
                icon: Clock,
                tone: "purple",
              },
            ]}
          />
          <FilterBar
            search={{ value: search, onChange: setSearch, placeholder: "Search integrations..." }}
            filters={[
              {
                label: "Category",
                allLabel: "All categories",
                value: category,
                onChange: setCategory,
                options: (data?.categories ?? []).map(({ key, label }) => ({ value: key, label })),
                className: "sm:w-56",
              },
              { label: "State", allLabel: "All states", value: state, onChange: setState, options: STATES },
            ]}
            onClear={clear}
          />
          {loading ? (
            <CardListSkeleton label="Loading integrations" />
          ) : shown.length === 0 ? (
            <EmptyState title="No integration fits" description="Try another word or filter." />
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {shown.map((integration) => (
                <IntegrationCard
                  key={integration.key}
                  integration={integration}
                  busy={busy}
                  onConnect={connectOf(integration)}
                  onAction={handleAction(integration)}
                />
              ))}
            </div>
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
