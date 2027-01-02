import { AgentPopup } from "./AgentPopup";
import { RecordAgentsCard } from "./RecordAgentsCard";
import type { RecordAgents } from "./useRecordAgents";

interface PageAgentsProps {
  agents: RecordAgents;
  /** The open tab of the page. */
  tab: string;
  /** The tab that has a card of its own for the agents. */
  mainTab?: string;
}

/** Stands once below the tabs of a record: the agents whose answers belong to the open tab, and their popup. */
export const PageAgents = ({ agents, tab, mainTab = "overview" }: PageAgentsProps) => (
  <>
    {tab !== mainTab && <RecordAgentsCard agents={agents} tab={tab} isMain={false} className="mt-6" />}
    <AgentPopup agents={agents} />
  </>
);
