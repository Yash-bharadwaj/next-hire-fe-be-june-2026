import {
  BarChart3,
  BookOpen,
  Bot,
  Briefcase,
  Building,
  Building2,
  Calendar,
  CalendarCheck,
  Crown,
  FileText,
  Home,
  LayoutDashboard,
  Mail,
  MessageSquare,
  Network,
  Plus,
  Search,
  Shield,
  Sparkles,
  Ticket,
  Trophy,
  Users,
  Workflow,
  type LucideIcon,
  UserRound,
  UserCog,
  Plug,
  Webhook,
  Zap,
  ArrowLeftRight,
} from "lucide-react";

export interface NavEntry {
  title: string;
  url: string;
  icon: LucideIcon;
  /** Marks searches that use AI. */
  aiPowered?: boolean;
}

export interface NavSection {
  label?: string;
  entries: NavEntry[];
  /** Folded until opened, or until one of its pages is open. */
  collapsible?: { title: string; icon: LucideIcon };
}

interface RoleNavigation {
  sections: NavSection[];
}

const RECRUITER_MAIN: NavEntry[] = [
  { title: "Home", url: "/dashboard", icon: Home },
  { title: "Dashboards", url: "/dashboard/dashboards", icon: LayoutDashboard },
  { title: "Jobs", url: "/dashboard/jobs", icon: Briefcase },
  { title: "Candidates", url: "/dashboard/candidates", icon: Users },
  { title: "Submissions", url: "/dashboard/submissions", icon: FileText },
  { title: "Interviews", url: "/dashboard/interviews", icon: CalendarCheck },
  { title: "Placements", url: "/dashboard/placements", icon: Trophy },
  { title: "Business Partners", url: "/dashboard/business-partners", icon: Building2 },
  { title: "Reports", url: "/dashboard/reports", icon: BarChart3 },
];

const RECRUITER_QUICK: NavEntry[] = [
  { title: "Create Job", url: "/dashboard/jobs/new", icon: Plus },
  { title: "Search Candidates", url: "/dashboard/search", icon: Search, aiPowered: true },
  { title: "Search Jobs", url: "/dashboard/search-jobs", icon: Search, aiPowered: true },
  { title: "Task Planner", url: "/dashboard/calendar", icon: Calendar },
  { title: "Email Center", url: "/dashboard/emails", icon: Mail },
  { title: "Tickets", url: "/dashboard/tickets", icon: Ticket },
  { title: "Docs", url: "/docs", icon: BookOpen },
];

const NAVIGATION: Record<string, RoleNavigation> = {
  recruiter: {
    sections: [{ entries: RECRUITER_MAIN }, { label: "Quick Actions", entries: RECRUITER_QUICK }],
  },
  candidate: {
    sections: [
      {
        entries: [
          { title: "Home", url: "/dashboard", icon: Home },
          { title: "My Profile", url: "/dashboard/profile", icon: UserRound },
          { title: "Find Jobs", url: "/dashboard/job-search", icon: Search },
          { title: "My Applications", url: "/dashboard/my-submissions", icon: FileText },
          { title: "Interviews", url: "/dashboard/interviews", icon: CalendarCheck },
          { title: "My Placements", url: "/dashboard/my-placements", icon: Trophy },
        ],
      },
    ],
  },
  vendor: {
    sections: [
      {
        entries: [
          { title: "Home", url: "/dashboard", icon: Home },
          { title: "Job Board", url: "/dashboard/vendor/jobs", icon: Briefcase },
          { title: "Candidate Pool", url: "/dashboard/vendor/candidates", icon: Users },
          { title: "Submissions", url: "/dashboard/vendor/submissions", icon: FileText },
          { title: "Placements", url: "/dashboard/my-placements", icon: Trophy },
          { title: "My Profile", url: "/dashboard/profile", icon: UserRound },
        ],
      },
    ],
  },
};

const SETTINGS: RoleNavigation = {
  sections: [
    {
      label: "Settings",
      entries: [
        { title: "Company Profile", url: "/dashboard/settings?tab=company", icon: Building },
        { title: "Placement Types", url: "/dashboard/settings?tab=placement-types", icon: Trophy },
        { title: "Org Hierarchy", url: "/dashboard/org-hierarchy", icon: Network },
        { title: "Permissions", url: "/dashboard/settings?tab=permissions", icon: Shield },
        { title: "Roles", url: "/dashboard/settings?tab=roles", icon: Crown },
        { title: "Users", url: "/dashboard/settings?tab=users", icon: UserCog },
        { title: "Companies", url: "/dashboard/settings?tab=companies", icon: Building2 },
        { title: "Integrations", url: "/dashboard/settings?tab=integrations", icon: Plug },
        { title: "AI Models", url: "/dashboard/settings?tab=ai-models", icon: Sparkles },
        { title: "AI Workbench", url: "/dashboard/settings?tab=ai-workbench", icon: Bot },
        { title: "Communication Manager", url: "/dashboard/communication-manager", icon: MessageSquare },
      ],
    },
    {
      collapsible: { title: "Extensibility", icon: Workflow },
      entries: [
        { title: "Event Binding", url: "/dashboard/settings?tab=event-binding", icon: Webhook },
        { title: "Event Manager", url: "/dashboard/settings?tab=event-manager", icon: Zap },
        { title: "Mapping Builder", url: "/dashboard/settings?tab=mapping-builder", icon: ArrowLeftRight },
      ],
    },
  ],
};

const SETTINGS_PATHS = [
  "/dashboard/settings",
  "/dashboard/org-hierarchy",
  "/dashboard/communication-manager",
  "/dashboard/users",
];

const isUnder = (pathname: string, path: string) => pathname === path || pathname.startsWith(`${path}/`);

export const navigationFor = (role?: string): RoleNavigation => NAVIGATION[role ?? ""] ?? NAVIGATION.recruiter;

/** The menu for the page on screen: Settings pages swap it for their own. */
export const sidebarFor = (role: string | undefined, pathname: string): RoleNavigation =>
  role === "recruiter" && SETTINGS_PATHS.some((path) => isUnder(pathname, path)) ? SETTINGS : navigationFor(role);

/** The one entry to highlight: the most specific one that matches the address. */
export const activeUrl = (sections: NavSection[], pathname: string, search: string): string | undefined => {
  const tab = new URLSearchParams(search).get("tab") ?? "users";
  const matches = sections
    .flatMap((section) => section.entries)
    .filter(({ url }) => {
      const [path, query] = url.split("?");
      if (query) {
        const isUserPage = isUnder(pathname, "/dashboard/users") && query === "tab=users";
        return isUserPage || (pathname === path && query === `tab=${tab}`);
      }
      return path === "/dashboard" ? pathname === path : isUnder(pathname, path);
    });
  return matches.sort((a, b) => b.url.length - a.url.length)[0]?.url;
};
