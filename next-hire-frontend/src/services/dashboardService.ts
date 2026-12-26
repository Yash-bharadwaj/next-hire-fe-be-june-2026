import { apiClient } from "@/lib/api";
import { hereAndNow } from "@/lib/here";

export type ProfilePart = "phone" | "location" | "bio" | "skills" | "experience" | "resume";

export interface DashboardStats {
  overview: {
    totalJobs?: number;
    activeJobs?: number;
    totalSubmissions?: number;
    newSubmissions?: number;
    activeSubmissions?: number;
    totalInterviews?: number;
    upcomingInterviews?: number;
    interviewsToday?: number;
    quietJobs?: number;
    overdueTasks?: number;
    inInterviews?: number;
    activeCandidates?: number;
    pendingSubmissions?: number;
    totalPlacements?: number;
    activePlacements?: number;
    totalApplications?: number;
    activeApplications?: number;
    interviews?: number;
    offers?: number;
    placements?: number;
    availableJobs?: number;
    totalRevenue?: number;
    // null when this month's placements span more than one currency.
    revenueCurrency?: string | null;
    revenueChangePercent?: number | null;
    avgResponseHours?: number | null;
    responseTimeChangePercent?: number | null;
  };
  /** The candidate's next interview, if one is planned. */
  nextInterview?: { id: string; scheduled_at: string; job_title?: string; company_name?: string } | null;
  /** How complete the candidate's profile is. */
  profile?: { percent: number; missing: ProfilePart[] };
}

export interface Activity {
  type: string;
  action: string;
  /** Done by the person themselves. */
  is_own?: boolean;
  submission_id?: string;
  /** The newest failed run of an automation. */
  run_id?: string;
  candidate?: string;
  /** What the automation was about. */
  record?: string;
  /** A message from an automation: its id, and the kind of record it is about with its id. */
  notice_id?: string;
  module?: string;
  record_id?: string;
  job?: string;
  company?: string;
  status?: string;
  timestamp: string;
}

export interface DashboardStatsResponse {
  success: boolean;
  data: DashboardStats;
}

export interface ActivityResponse {
  success: boolean;
  data: {
    activities: Activity[];
  };
}

class DashboardService {
  private baseUrl = "/dashboard";

  async getDashboardStats(): Promise<DashboardStatsResponse> {
    const response = await apiClient.get<DashboardStatsResponse["data"]>(`${this.baseUrl}/stats`, hereAndNow());
    return response.data;
  }

  async getRecentActivity(limit: number = 20): Promise<ActivityResponse> {
    const response = await apiClient.get<ActivityResponse["data"]>(`${this.baseUrl}/activity?limit=${limit}`);
    return response.data;
  }
}

export const dashboardService = new DashboardService();
