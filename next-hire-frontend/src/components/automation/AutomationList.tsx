import { useState } from "react";
import { Activity, Copy, Pencil, Trash2, UserMinus, Users } from "lucide-react";
import { Link } from "react-router-dom";
import { IconButton } from "@/components/shared/IconButton";
import { SearchInput } from "@/components/shared/SearchInput";
import { SectionCard } from "@/components/shared/SectionCard";
import { EmptyState } from "@/components/shared/States";
import { StatusBadge, ToneBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useConfirm } from "@/hooks/use-confirm";
import { useAction } from "@/hooks/useAction";
import { useTeamMembers } from "@/hooks/useTeamMembers";
import { isAllowed } from "@/lib/access";
import { automationParts, automationUrls, savedText, templateUrls } from "@/lib/automations";
import { formatCount, formatTimeAgo } from "@/lib/format";
import { automationService, type Automation, type Catalogue, type Connection } from "@/services/automationService";
import { AutomationSentence } from "./AutomationSentence";

interface AutomationRowProps {
  automation: Automation;
  catalogue: Catalogue;
  connections: Connection[];
  onChanged: () => Promise<void>;
}

const AutomationRow = ({ automation, catalogue, connections, onChanged }: AutomationRowProps) => {
  const { id, name, is_active, is_shared, agent_id, last_run, results } = automation;
  const { busy, runAndConfirm } = useAction();
  const confirm = useConfirm();
  // One that belongs to an agent is changed there.
  const mayChange = isAllowed(automation, "automation.manage") && !agent_id;
  const editUrl = agent_id ? templateUrls.configure(agent_id) : automationUrls.edit(id);

  const handleSwitch = async (isOn: boolean) => {
    const done = await runAndConfirm(() => automationService.update(id, { is_active: isOn }), {
      success: isOn ? `${name} is on` : `${name} is off`,
      failure: "Couldn't switch the event",
    });
    if (done) await onChanged();
  };

  const handleShare = async () => {
    const agreed =
      is_shared ||
      (await confirm({
        title: `Share ${name} with colleagues?`,
        description:
          "Every recruiter can see it and take a copy, with the templates it uses. A copy works with their own records and is theirs. Your connections and keys are not shared.",
        confirmText: "Share",
      }));
    if (!agreed) return;
    const messages = {
      success: is_shared ? "No longer shared. Copies that were taken stay." : "Colleagues can take a copy now",
      failure: "Couldn't change the sharing",
    };
    if (await runAndConfirm(() => automationService.update(id, { is_shared: !is_shared }), messages)) await onChanged();
  };

  const handleCopy = async () => {
    const messages = { success: "Copy created. It is turned off.", failure: "Couldn't create a copy" };
    if (await runAndConfirm(() => automationService.copy(id), messages)) await onChanged();
  };

  const handleDelete = async () => {
    const agreed = await confirm({
      title: `Delete ${name}?`,
      description: "Its activity and history are deleted too. To stop it for a while, turn it off instead.",
      confirmText: "Delete",
      variant: "destructive",
    });
    if (!agreed) return;
    const messages = { success: "Event deleted", failure: "Couldn't delete the event" };
    if (await runAndConfirm(() => automationService.remove(id), messages)) await onChanged();
  };

  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-3 py-4 first:pt-0 last:pb-0">
      <Switch checked={is_active} disabled={busy || !mayChange} onCheckedChange={handleSwitch} aria-label={name} />
      <div className="min-w-0 flex-1 basis-60 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <Link to={editUrl} className="font-medium text-foreground hover:underline">
            {name}
          </Link>
          {agent_id && <ToneBadge tone="blue">AI Agent</ToneBadge>}
          {is_shared && <ToneBadge tone="purple">Shared</ToneBadge>}
        </div>
        <AutomationSentence catalogue={catalogue} connections={connections} automation={automation} />
        {results.ran > 0 && (
          <p className="text-xs text-muted-foreground">
            Last 30 days: ran {formatCount(results.ran, "time")}, {formatCount(results.actions, "action")} done.
            {results.saved_minutes > 0 && ` ${savedText(results.saved_minutes)} saved.`}
          </p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        {last_run ? (
          <Link to={automationUrls.run(last_run.id)} className="flex items-center gap-2 hover:underline">
            <StatusBadge kind="automationRun" value={last_run.status} />
            {formatTimeAgo(last_run.created_at)}
          </Link>
        ) : (
          "Has not run yet"
        )}
        {/* One failure that was also the last run is already shown. */}
        {results.failed > (last_run?.status === "failed" ? 1 : 0) && (
          <Link to={automationUrls.outputs({ automation: id, status: "failed" })}>
            <ToneBadge tone="red">{results.failed} failed</ToneBadge>
          </Link>
        )}
      </div>
      <div className="flex gap-1">
        <Button asChild variant="ghost" size="sm">
          <Link to={automationUrls.events(id)}>
            <Activity />
            Activity
          </Link>
        </Button>
        {(mayChange || agent_id) && (
          <Button asChild variant="ghost" size="sm">
            <Link to={editUrl}>
              <Pencil />
              Edit
            </Link>
          </Button>
        )}
        {mayChange && (
          <>
            <IconButton label="Duplicate" icon={Copy} disabled={busy} onClick={handleCopy} />
            <IconButton
              label={is_shared ? "Stop Sharing" : "Share with Colleagues"}
              icon={is_shared ? UserMinus : Users}
              disabled={busy}
              onClick={handleShare}
            />
            <IconButton label="Delete Event" icon={Trash2} danger loading={busy} onClick={handleDelete} />
          </>
        )}
      </div>
    </li>
  );
};

type AutomationListProps = Omit<AutomationRowProps, "automation"> & { automations: Automation[] };

/** Every automation as a sentence, with its switch and how it last went. */
export const AutomationList = ({ automations, ...shared }: AutomationListProps) => {
  const [search, setSearch] = useState("");
  const team = useTeamMembers();
  const term = search.trim().toLowerCase();
  const matching = automations.filter((automation) => {
    const names = { connections: shared.connections, team };
    const { event = "", conditions, actions } = automationParts(shared.catalogue, names, automation);
    return [automation.name, event, conditions, actions].join(" ").toLowerCase().includes(term);
  });
  return (
    <SectionCard
      title="All Events"
      action={
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Search by name or action..."
          className="w-44 sm:w-64"
        />
      }
    >
      {matching.length ? (
        <ul className="divide-y">
          {matching.map((automation) => (
            <AutomationRow key={automation.id} automation={automation} {...shared} />
          ))}
        </ul>
      ) : (
        <EmptyState compact title={term ? "Nothing matches your search" : "No event is switched on"} />
      )}
    </SectionCard>
  );
};
