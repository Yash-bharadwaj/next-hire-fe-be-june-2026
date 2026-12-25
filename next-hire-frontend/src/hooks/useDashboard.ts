import { useApiQuery } from "@/hooks/useApiQuery";
import { dashboardService } from "@/services/dashboardService";
import { useAuth } from "@/contexts/AuthContext";

export const useDashboard = () => {
  const { user } = useAuth();
  const { data: stats, ...query } = useApiQuery({
    key: ["dashboard", "stats"],
    load: async () => (await dashboardService.getDashboardStats()).data,
    enabled: !!user,
    failureMessage: "Couldn't fetch dashboard stats",
    missingShownByPage: true,
  });
  return { stats, ...query };
};
