import { useAccess } from "@/hooks/useAccess";
import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { ChevronDown } from "lucide-react";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { activeUrl, sidebarFor, type NavEntry, type NavSection } from "@/config/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { cn } from "@/lib/utils";

interface Accent {
  sidebar: string;
  header: string;
  logo: string;
  name: string;
  label: string;
  active: string;
  idle: string;
  icon: string;
}

/** Each kind of user has its own colour. */
const ACCENTS: Record<string, Accent> = {
  recruiter: {
    sidebar: "from-green-50 to-green-50/80",
    header: "border-green-100/50 from-green-50 to-green-100/30",
    logo: "from-green-600 to-green-500 shadow-green-500/20",
    name: "from-green-700 to-green-600",
    label: "text-green-700",
    active: "from-green-500 to-green-600 shadow-green-500/30 focus-visible:ring-green-600",
    idle: "hover:bg-green-100/60 hover:text-green-700 focus-visible:ring-green-600",
    icon: "text-green-600",
  },
  vendor: {
    sidebar: "from-vendor-50 to-vendor-50/80",
    header: "border-vendor-100/50 from-vendor-50 to-vendor-100/30",
    logo: "from-vendor-600 to-vendor-500 shadow-vendor-500/20",
    name: "from-vendor-700 to-vendor-600",
    label: "text-vendor-700",
    active: "from-vendor-500 to-vendor-600 shadow-vendor-500/30 focus-visible:ring-vendor-600",
    idle: "hover:bg-vendor-100/60 hover:text-vendor-700 focus-visible:ring-vendor-600",
    icon: "text-vendor-600",
  },
  candidate: {
    sidebar: "from-candidate-50 to-candidate-50/80",
    header: "border-candidate-100/50 from-candidate-50 to-candidate-100/30",
    logo: "from-candidate-600 to-candidate-500 shadow-candidate-500/20",
    name: "from-candidate-700 to-candidate-600",
    label: "text-candidate-700",
    active: "from-candidate-500 to-candidate-600 shadow-candidate-500/30 focus-visible:ring-candidate-600",
    idle: "hover:bg-candidate-100/60 hover:text-candidate-700 focus-visible:ring-candidate-600",
    icon: "text-candidate-600",
  },
  client: {
    sidebar: "from-client-50 to-client-50/80",
    header: "border-client-100/50 from-client-50 to-client-100/30",
    logo: "from-client-600 to-client-500 shadow-client-500/20",
    name: "from-client-700 to-client-600",
    label: "text-client-700",
    active: "from-client-500 to-client-600 shadow-client-500/30 focus-visible:ring-client-600",
    idle: "hover:bg-client-100/60 hover:text-client-700 focus-visible:ring-client-600",
    icon: "text-client-600",
  },
};

const PAGE_THEMES = ["vendor", "candidate", "client"];

const ITEM_CLASSES =
  "flex h-9 w-full items-center gap-3 rounded-lg text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2";

const AiBadge = () => (
  <span className="ml-auto shrink-0 rounded-full bg-purple-100 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-purple-700">
    AI
  </span>
);

interface NavItemProps {
  entry: NavEntry;
  active: boolean;
  collapsed: boolean;
  accent: Accent;
  onNavigate: () => void;
}

const NavItem = ({
  entry: { title, url, icon: Icon, aiPowered },
  active,
  collapsed,
  accent,
  onNavigate,
}: NavItemProps) => (
  <SidebarMenuItem>
    <Tooltip>
      <TooltipTrigger asChild>
        <Link
          to={url}
          onClick={onNavigate}
          aria-current={active ? "page" : undefined}
          aria-label={collapsed ? title : undefined}
          className={cn(
            ITEM_CLASSES,
            collapsed ? "justify-center" : "px-3",
            active ? `bg-gradient-to-r text-white shadow-md ${accent.active}` : `text-foreground/80 ${accent.idle}`,
          )}
        >
          <Icon className={cn("h-[18px] w-[18px] shrink-0", active ? "text-white" : accent.icon)} />
          {!collapsed && <span className="min-w-0 truncate">{title}</span>}
          {!collapsed && aiPowered && <AiBadge />}
        </Link>
      </TooltipTrigger>
      {collapsed && (
        <TooltipContent side="right">
          {title}
          {aiPowered && " (AI)"}
        </TooltipContent>
      )}
    </Tooltip>
  </SidebarMenuItem>
);

interface NavGroupProps extends Omit<NavItemProps, "entry" | "active"> {
  section: NavSection;
  current?: string;
}

const NavGroup = ({ section: { label, entries, collapsible }, current, ...item }: NavGroupProps) => {
  const holdsCurrent = entries.some((entry) => entry.url === current);
  const [open, setOpen] = useState(holdsCurrent);
  const { collapsed, accent } = item;
  // With only icons in view there is no room for a heading to open.
  const showEntries = !collapsible || collapsed || open;

  useEffect(() => {
    if (holdsCurrent) setOpen(true);
  }, [holdsCurrent]);

  return (
    <SidebarGroup>
      {label && !collapsed && (
        <SidebarGroupLabel className={cn("text-xs font-semibold uppercase tracking-wider", accent.label)}>
          {label}
        </SidebarGroupLabel>
      )}
      <SidebarGroupContent>
        {collapsible && !collapsed && (
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
            className={cn(ITEM_CLASSES, "px-3 text-foreground/80", accent.idle)}
          >
            <collapsible.icon className={cn("h-[18px] w-[18px] shrink-0", accent.icon)} />
            {collapsible.title}
            <ChevronDown className={cn("ml-auto h-4 w-4 transition-transform", !open && "-rotate-90", accent.icon)} />
          </button>
        )}
        {showEntries && (
          <SidebarMenu className={cn(collapsible && !collapsed && "mt-1 pl-4")}>
            {entries.map((entry) => (
              <NavItem key={entry.url} entry={entry} active={entry.url === current} {...item} />
            ))}
          </SidebarMenu>
        )}
      </SidebarGroupContent>
    </SidebarGroup>
  );
};

/** The menu on the left, for every kind of user. Its entries are in config/navigation. */
export const AppSidebar = () => {
  const { state, isMobile, setOpenMobile } = useSidebar();
  const collapsed = state === "collapsed" && !isMobile;
  const { pathname, search } = useLocation();
  const { user } = useAuth();
  const role = user?.role;
  const accent = ACCENTS[role ?? ""] ?? ACCENTS.recruiter;
  const { mayOpen } = useAccess();
  const menu = sidebarFor(role, pathname);
  const sections = menu.sections
    .map((section) => ({ ...section, entries: section.entries.filter(({ url }) => mayOpen(url)) }))
    .filter(({ entries }) => entries.length > 0);
  const current = activeUrl(sections, pathname, search);

  useEffect(() => {
    if (!role || !PAGE_THEMES.includes(role)) return;
    const theme = `${role}-theme`;
    document.body.classList.add(theme);
    return () => document.body.classList.remove(theme);
  }, [role]);

  return (
    <Sidebar collapsible="icon" className={cn("border-r-0 bg-gradient-to-b via-white shadow-xl", accent.sidebar)}>
      <SidebarHeader
        className={cn("border-b bg-gradient-to-r", collapsed ? "items-center px-2 py-4" : "p-4", accent.header)}
      >
        <Link to="/dashboard" className="flex items-center gap-2">
          <span className="sr-only">Home</span>
          <span
            className={cn(
              "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br text-xs font-semibold text-white shadow-lg",
              accent.logo,
            )}
          >
            TNH
          </span>
          {!collapsed && (
            <span>
              <span className={cn("block bg-gradient-to-r bg-clip-text font-semibold text-transparent", accent.name)}>
                thenexthire
              </span>
              <span className={cn("block text-xs font-medium", accent.label)}>{menu.subtitle}</span>
            </span>
          )}
        </Link>
      </SidebarHeader>
      <SidebarContent>
        {sections.map((section, index) => (
          <NavGroup
            key={section.label ?? section.collapsible?.title ?? index}
            section={section}
            current={current}
            collapsed={collapsed}
            accent={accent}
            onNavigate={() => setOpenMobile(false)}
          />
        ))}
      </SidebarContent>
    </Sidebar>
  );
};
