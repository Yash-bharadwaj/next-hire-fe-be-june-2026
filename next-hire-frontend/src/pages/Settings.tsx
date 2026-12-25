import { useSearchParams } from "react-router-dom";
import { SamplePage } from "@/components/shared/SamplePage";
import AIWorkbench from "./AIWorkbench";
import UserManagement from "./UserManagement";
import Permissions from "./Permissions";
import Roles from "./Roles";
import ApplicationUsageReport from "./ApplicationUsageReport";
import Integrations from "./Integrations";
import EventBinding from "./EventBinding";
import EventManager from "./EventManager";
import MappingBuilder from "./MappingBuilder";

const TABS = [
  "users",
  "permissions",
  "roles",
  "application-usage",
  "integrations",
  "event-binding",
  "event-manager",
  "mapping-builder",
  "ai-workbench",
];

const Settings = () => {
  const [searchParams] = useSearchParams();
  const requestedTab = searchParams.get("tab") ?? "";
  const currentTab = TABS.includes(requestedTab) ? requestedTab : "users";
  // Connected to the server, unlike the other tabs.
  if (currentTab === "integrations") return <Integrations />;
  if (currentTab === "event-binding") return <EventBinding />;
  if (currentTab === "event-manager") return <EventManager />;
  if (currentTab === "mapping-builder") return <MappingBuilder />;
  if (currentTab === "ai-workbench") return <AIWorkbench />;

  return (
    <SamplePage>
      {currentTab === "users" && <UserManagement />}
      {currentTab === "permissions" && <Permissions />}
      {currentTab === "roles" && <Roles />}
      {currentTab === "application-usage" && <ApplicationUsageReport />}
    </SamplePage>
  );
};

export default Settings;
