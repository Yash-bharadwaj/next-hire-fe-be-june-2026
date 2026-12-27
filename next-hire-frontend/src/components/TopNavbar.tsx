import { useAccess } from "@/hooks/useAccess";
import { StatusBadge, ToneBadge } from "@/components/shared/StatusBadge";
import { UserAvatar } from "@/components/shared/UserAvatar";
import {
  User,
  ChevronDown,
  Database,
  Settings,
  Bot,
  MoreHorizontal,
  FileText,
  Home,
  LogOut,
  Undo2,
} from "lucide-react";
import { IconButton } from "@/components/shared/IconButton";
import { MayaChatbot } from "@/components/MayaChatbot";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { GlobalSearch } from "@/components/GlobalSearch";
import { NotificationsMenu } from "@/components/NotificationsMenu";
import { useNavigate, useLocation } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { API_BASE_URL } from "@/lib/api";
import { capitalize } from "@/lib/format";
import { hasOwnSession } from "@/lib/session";

export function TopNavbar() {
  const navigate = useNavigate();
  const location = useLocation();
  const { logout, openDemo, leaveDemo, user } = useAuth();
  const { may, mayOpen } = useAccess();
  const isSettingsPage =
    location.pathname.startsWith("/dashboard/settings") ||
    location.pathname === "/dashboard/org-hierarchy" ||
    location.pathname === "/dashboard/communication-manager";

  const fullName = [user?.first_name, user?.last_name].filter(Boolean).join(" ").trim();
  const displayName = fullName || user?.email?.split("@")[0] || "Team Member";
  const userEmail = user?.email || "user@thenexthire.com";
  const roleLabel = user?.team_role ?? capitalize(user?.role ?? "");
  const avatarUrl = user?.profile_image_url ? `${API_BASE_URL}${user.profile_image_url}` : undefined;

  const handleLogout = async () => {
    await logout();
    navigate("/auth/login");
  };

  return (
    <div className="flex min-w-0 flex-1 items-center justify-between px-2 sm:px-4">
      <GlobalSearch />

      {/* Right side */}
      <div className="flex items-center gap-1 sm:gap-2">
        {user?.is_demo && (
          <ToneBadge tone="yellow" className="hidden sm:inline-flex">
            Demo Data
          </ToneBadge>
        )}

        {/* Home Button - Show only on settings page */}
        {isSettingsPage && <IconButton label="Home" icon={Home} size="icon" onClick={() => navigate("/dashboard")} />}

        {/* Settings */}
        {mayOpen("/dashboard/settings") && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <IconButton label="Settings" icon={Settings} size="icon" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60 bg-white">
              {mayOpen("/dashboard/settings?tab=ai-workbench") && (
                <DropdownMenuItem className="p-3" onClick={() => navigate("/dashboard/settings?tab=ai-workbench")}>
                  <Bot className="size-4 mr-3" />
                  AI Agent Settings
                </DropdownMenuItem>
              )}
              <DropdownMenuItem className="p-3" onClick={() => navigate("/dashboard/settings")}>
                <MoreHorizontal className="size-4 mr-3" />
                All Settings
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}

        <NotificationsMenu />
        <MayaChatbot />

        {/* User menu */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" className="h-11 px-2 hover:bg-green-50">
              <span className="sr-only">Your Account</span>
              <UserAvatar name={displayName} src={avatarUrl} />
              <div className="hidden md:block text-left">
                <p className="text-sm font-medium text-foreground">{displayName}</p>
                <p className="text-xs text-green-600">{roleLabel}</p>
              </div>
              <ChevronDown className="size-4 text-muted-foreground" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-80 p-0 bg-white border-green-200 shadow-2xl z-50">
            {/* User Header */}
            <div className="p-4 border-b border-green-100 bg-gradient-to-r from-green-50 to-green-100/50">
              <div className="flex items-center gap-3">
                <UserAvatar name={displayName} src={avatarUrl} size="md" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold capitalize text-foreground">{displayName}</p>
                  <p className="truncate text-sm text-green-600" title={userEmail}>
                    {userEmail}
                  </p>
                </div>
                <StatusBadge kind="user" value={user?.status ?? "active"} />
              </div>
            </div>

            {/* Menu Items */}
            <div className="py-2">
              <DropdownMenuItem className="p-0 hover:bg-green-50 focus:bg-green-50">
                <button
                  className="w-full flex items-center gap-3 px-4 py-3 text-foreground/80 hover:text-green-700"
                  onClick={() => navigate("/dashboard/profile")}
                >
                  <User className="size-5 text-green-600" />
                  <span>Personal Info</span>
                </button>
              </DropdownMenuItem>
              <DropdownMenuItem className="p-0 hover:bg-green-50 focus:bg-green-50">
                <button
                  className="w-full flex items-center gap-3 px-4 py-3 text-foreground/80 hover:text-green-700"
                  onClick={() => navigate("/dashboard/account")}
                >
                  <FileText className="size-5 text-green-600" />
                  <span>MyAccount</span>
                </button>
              </DropdownMenuItem>
              {may("demo.open") && user?.has_demo && !user.is_demo && (
                <DropdownMenuItem className="p-0 hover:bg-green-50 focus:bg-green-50">
                  <button
                    className="w-full flex items-center gap-3 px-4 py-3 text-foreground/80 hover:text-green-700"
                    onClick={openDemo}
                  >
                    <Database className="size-5 text-green-600" />
                    <span>Open Demo Data</span>
                  </button>
                </DropdownMenuItem>
              )}
              {user?.is_demo && hasOwnSession() && (
                <DropdownMenuItem className="p-0 hover:bg-green-50 focus:bg-green-50">
                  <button
                    className="w-full flex items-center gap-3 px-4 py-3 text-foreground/80 hover:text-green-700"
                    onClick={leaveDemo}
                  >
                    <Undo2 className="size-5 text-green-600" />
                    <span>Back to Your Data</span>
                  </button>
                </DropdownMenuItem>
              )}
            </div>

            {/* Logout Button */}
            <div className="p-2 border-t border-green-100">
              <DropdownMenuItem className="p-0 hover:bg-red-50 focus:bg-red-50">
                <button
                  className="w-full flex items-center justify-center px-4 py-3 text-foreground/80 hover:text-red-600 border border-border rounded-lg hover:border-red-300 transition-colors"
                  onClick={handleLogout}
                >
                  <LogOut className="size-4 mr-2" />
                  <span>Logout</span>
                </button>
              </DropdownMenuItem>
            </div>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
}
