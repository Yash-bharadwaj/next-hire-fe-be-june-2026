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

/** The picture of an integration, the same wherever it shows. */
export const IntegrationIcon = ({ icon, tone }: Pick<Integration, "icon" | "tone">) => {
  const Icon = ICONS[icon] ?? Plug;
  return (
    <div className={cn("shrink-0 rounded-lg p-2", TONES[tone] ?? "bg-muted text-foreground")}>
      <Icon className="size-5" aria-hidden />
    </div>
  );
};
