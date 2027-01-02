import type { ComponentType } from "react";
import { Navigate, useSearchParams } from "react-router-dom";
import { SamplePage } from "@/components/shared/SamplePage";
import { useAccess } from "@/hooks/useAccess";
import { teamUrls } from "@/lib/team";
import AIModels from "./AIModels";
import AIWorkbench from "./AIWorkbench";
import Companies from "./Companies";
import CompanyProfile from "./CompanyProfile";
import UserManagement from "./UserManagement";
import Permissions from "./Permissions";
import PlacementTypes from "./PlacementTypes";
import Roles from "./Roles";
import ApplicationUsageReport from "./ApplicationUsageReport";
import Integrations from "./Integrations";
import EventBinding from "./EventBinding";
import EventManager from "./EventManager";
import MappingBuilder from "./MappingBuilder";

const TABS: Record<string, ComponentType> = {
  company: CompanyProfile,
  "placement-types": PlacementTypes,
  users: UserManagement,
  permissions: Permissions,
  roles: Roles,
  integrations: Integrations,
  "event-binding": EventBinding,
  "event-manager": EventManager,
  "mapping-builder": MappingBuilder,
  "ai-models": AIModels,
  "ai-workbench": AIWorkbench,
  companies: Companies,
  // Not connected to the server yet, unlike the others.
  "application-usage": () => (
    <SamplePage>
      <ApplicationUsageReport />
    </SamplePage>
  ),
};

const Settings = () => {
  const [searchParams] = useSearchParams();
  const { mayOpen } = useAccess();
  const Tab = TABS[searchParams.get("tab") ?? ""];
  // Everyone in the team may see the org hierarchy, so settings always open somewhere.
  if (!Tab) return <Navigate to={mayOpen(teamUrls.users) ? teamUrls.users : teamUrls.chart} replace />;
  return <Tab />;
};

export default Settings;
