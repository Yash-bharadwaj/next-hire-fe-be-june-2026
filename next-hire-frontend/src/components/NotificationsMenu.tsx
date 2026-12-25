import { IconButton } from "@/components/shared/IconButton";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { formatDistanceToNow } from "date-fns";
import { Bell, FileText, TriangleAlert, Zap } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useAuth } from "@/contexts/AuthContext";
import { automationUrls, recordUrl } from "@/lib/automations";
import { dashboardService, type Activity } from "@/services/dashboardService";

const MAX_NOTIFICATIONS = 8;
const REFRESH_EVERY_MS = 5 * 60 * 1000;

const notificationUrl = (role: string | undefined, activity: Activity) => {
  if (activity.run_id) return automationUrls.run(activity.run_id);
  if (activity.module && activity.record_id) return recordUrl(activity.module, activity.record_id);
  if (role === "recruiter" && activity.submission_id) return `/dashboard/submissions/${activity.submission_id}`;
  return role === "vendor" ? "/dashboard/vendor/submissions" : "/dashboard/my-submissions";
};

/** Recent activity on the person's applications, messages from automations, and automations that failed. The badge counts what is new since they last opened it. */
export function NotificationsMenu() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const seenKey = `notifications-seen:${user?.id}`;
  const [lastSeen, setLastSeen] = useState(() => localStorage.getItem(seenKey) ?? "");

  // Shared by every page's top bar, so moving between pages doesn't ask again.
  const { data = [], isError: failed } = useQuery({
    queryKey: ["dashboard", "activity", MAX_NOTIFICATIONS],
    queryFn: async () => (await dashboardService.getRecentActivity(MAX_NOTIFICATIONS)).data.activities,
    enabled: !!user,
    refetchInterval: REFRESH_EVERY_MS,
  });

  const activities = data.filter(({ is_own }) => !is_own);
  const unread = activities.filter((activity) => activity.timestamp > lastSeen).length;

  const markAsSeen = (open: boolean) => {
    if (!open || activities.length === 0) return;
    const newest = activities[0].timestamp;
    localStorage.setItem(seenKey, newest);
    setLastSeen(newest);
  };

  return (
    <DropdownMenu onOpenChange={markAsSeen}>
      <div className="relative">
        <DropdownMenuTrigger asChild>
          <IconButton label={unread > 0 ? `Notifications (${unread} new)` : "Notifications"} icon={Bell} size="icon" />
        </DropdownMenuTrigger>
        {unread > 0 && (
          <span className="pointer-events-none absolute right-0 top-0 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] text-white">
            {unread}
          </span>
        )}
      </div>
      <DropdownMenuContent align="end" className="w-80">
        {activities.length === 0 && (
          <p className="p-4 text-sm text-center text-muted-foreground">
            {failed ? "Couldn't load notifications" : "You're all caught up"}
          </p>
        )}
        {activities.map((activity, index) => (
          <DropdownMenuItem
            key={activity.submission_id ?? activity.run_id ?? activity.notice_id ?? index}
            onClick={() => navigate(notificationUrl(user?.role, activity))}
          >
            {activity.run_id ? (
              <TriangleAlert className="mt-0.5 text-red-600" />
            ) : activity.notice_id ? (
              <Zap className="mt-0.5 text-blue-600" />
            ) : (
              <FileText className="mt-0.5 text-muted-foreground" />
            )}
            <div className="flex flex-col flex-1 min-w-0">
              <p className="text-sm">
                {activity.candidate ? `${activity.candidate}: ` : ""}
                {activity.action}
              </p>
              <p className="text-xs text-muted-foreground">
                {formatDistanceToNow(new Date(activity.timestamp), { addSuffix: true })}
              </p>
            </div>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
