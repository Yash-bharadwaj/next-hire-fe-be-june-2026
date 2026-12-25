import { TemplatesPage } from "@/components/automation/TemplatesPage";

/** The emails and documents that automations send and make. */
const CommunicationManager = () => (
  <TemplatesPage
    title="Communication Manager"
    description="The emails and documents that your event bindings send and make"
    noun="template"
    kinds={["email", "document"]}
  />
);

export default CommunicationManager;
