import type { TemplateContent } from "@/services/templateService";

/** What someone wrote under "Parameters": nothing, or numbers by name. Undefined when it is something else. */
export const readParameters = (text: string): Record<string, number> | undefined => {
  if (!text.trim()) return {};
  try {
    const read: unknown = JSON.parse(text);
    return typeof read === "object" && read !== null && !Array.isArray(read)
      ? (read as Record<string, number>)
      : undefined;
  } catch {
    return undefined;
  }
};

/** What a person takes for the same work, until someone says otherwise. The server counts with it too. */
export const USUAL_MINUTES = 10;

interface AgentForm {
  name: string;
  module: string;
  content: TemplateContent;
  parameters: string;
  isNew: boolean;
}

/** What is still missing in the form of an agent. The server checks the rest. */
export const agentFormGap = ({ name, module, content, parameters, isNew }: AgentForm): string | undefined => {
  if (!name.trim()) return "Agent name is required";
  if (isNew && !content.type) return "Agent type is required";
  if (!module) return "Context is required";
  if (isNew && (content.description ?? "").trim().length < 10) return "Description must be at least 10 characters";
  if (isNew && !content.permission) return "Permission is required";
  if ((content.instructions ?? "").trim().length < 20) return "Prompt must be at least 20 characters";
  const settings = readParameters(parameters);
  if (settings && "hourly_cost" in settings) return "Set the cost per hour at the top of the AI Workbench";
  if (settings && "minutes_saved" in settings) return "Enter the minutes in their own field";
  if (!settings) return 'Write the parameters as JSON, such as {"temperature": 0.7}';
  return undefined;
};
