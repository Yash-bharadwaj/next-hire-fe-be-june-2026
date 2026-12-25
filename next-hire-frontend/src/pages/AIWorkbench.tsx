import { AgentWorkbench } from "@/components/automation/agents/AgentWorkbench";
import { TemplatesPage } from "@/components/automation/TemplatesPage";

/** Settings > AI Workbench: the agents that automations can ask. */
const AIWorkbench = () => (
  <TemplatesPage
    title="AI Workbench"
    description="The AI agents that work for you, and how they are doing"
    noun="agent"
    kinds={["agent"]}
    Overview={AgentWorkbench}
  />
);

export default AIWorkbench;
