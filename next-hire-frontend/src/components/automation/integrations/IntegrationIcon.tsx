import type { ReactNode } from "react";
import {
  CalendarDays,
  Contact,
  Hash,
  Inbox,
  Mail,
  MessageSquareText,
  Network,
  Plug,
  Sparkles,
  Users,
  Webhook,
  Workflow,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { Integration } from "@/services/integrationService";

/** The server names the icon and the colour. One that is new there gets the plug until it is added here. */
const ICONS: Record<string, LucideIcon> = {
  calendar: CalendarDays,
  zap: Zap,
  workflow: Workflow,
  network: Network,
  webhook: Webhook,
  inbox: Inbox,
  sparkles: Sparkles,
  mail: Mail,
  plug: Plug,
  hash: Hash,
  users: Users,
  message: MessageSquareText,
  contact: Contact,
};
const TONES: Record<string, string> = {
  orange: "bg-orange-100 text-orange-600",
  purple: "bg-purple-100 text-purple-600",
  red: "bg-red-100 text-red-600",
  blue: "bg-blue-100 text-blue-600",
  green: "bg-green-100 text-green-600",
};

/**
 * The logos, by the key of their integration: a file with that name in
 * assets/integrations is all that a new one needs. They come from the open
 * collections "logos" and "simple-icons" of Iconify (CC0) and are part of the
 * app, so that no other server learns who opens this page.
 */
const LOGOS = Object.fromEntries(
  Object.entries(
    import.meta.glob<string>("@/assets/integrations/*.svg", { eager: true, query: "?url", import: "default" }),
  ).map(([path, url]) => [path.split("/").pop()?.replace(".svg", ""), url]),
);

type Pictured = Pick<Integration, "key" | "icon" | "tone">;

/** The logo of an integration, or an icon for what has none. The same wherever it shows. */
export const IntegrationIcon = ({ integration: { key, icon, tone } }: { integration: Pictured }) => {
  const logo = LOGOS[key];
  const Icon = ICONS[icon] ?? Plug;
  return logo ? (
    <div className="shrink-0 rounded-lg border border-border bg-white p-[7px]">
      <img src={logo} alt="" className="size-5 object-contain" />
    </div>
  ) : (
    <div className={cn("shrink-0 rounded-lg p-2", TONES[tone] ?? "bg-muted text-foreground")}>
      <Icon className="size-5" aria-hidden />
    </div>
  );
};

/** The heading of a pop-up about an integration, with its logo. */
export const IntegrationTitle = ({ integration, children }: { integration: Pictured; children: ReactNode }) => (
  <span className="flex items-center gap-3 text-left leading-tight">
    <IntegrationIcon integration={integration} />
    {children}
  </span>
);
