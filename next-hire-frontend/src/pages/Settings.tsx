import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { SamplePage } from "@/components/shared/SamplePage";
import AIWorkbench from "./AIWorkbench";
import UserManagement from "./UserManagement";
import Permissions from "./Permissions";
import Roles from "./Roles";
import ApplicationUsageReport from "./ApplicationUsageReport";
import IntegrationsTab from "@/components/IntegrationsTab";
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
  const [integrationStates, setIntegrationStates] = useState<Record<string, boolean>>({
    linkedin: true,
    indeed: false,
    ziprecruiter: false,
    monster: false,
    glassdoor: false,
    careerbuilder: false,
    jobboards: false,
    zapier: true,
    outlook: true,
    slack: false,
    github: false,
    zoom: false,
    greenhouse: false,
    twilio: false,
    ringcentral: false,
    voicemail: false,
    sms: false,
    whatsapp: false,
    teams: false,
  });
  const [webhookUrl, setWebhookUrl] = useState("");

  const toggleIntegration = (integrationId: string) => {
    setIntegrationStates((prev) => ({
      ...prev,
      [integrationId]: !prev[integrationId],
    }));
  };

  // Connected to the server, unlike the other tabs.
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
      {currentTab === "integrations" && (
        <IntegrationsTab
          integrationStates={integrationStates}
          toggleIntegration={toggleIntegration}
          webhookUrl={webhookUrl}
          setWebhookUrl={setWebhookUrl}
        />
      )}
    </SamplePage>
  );
};

export default Settings;
