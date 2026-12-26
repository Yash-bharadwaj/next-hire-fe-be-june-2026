import { Award, Briefcase, CalendarCheck, Clock, FileText, ListTodo, Moon, Trophy, UserCheck } from "lucide-react";
import type { StatCardData } from "@/components/shared/StatCard";
import { formatDateTime, formatTime } from "@/lib/format";
import type { DashboardStats } from "@/services/dashboardService";

type Cards = (stats: Partial<DashboardStats>) => StatCardData[];

const isToday = (moment: string) => new Date(moment).toDateString() === new Date().toDateString();

/**
 * What each person should look at first. Every number opens the list it counts,
 * so it must follow the same rule there.
 */
export const HOME_CARDS: Record<string, Cards> = {
  recruiter: ({ overview = {} }) => [
    {
      title: "Interviews Today",
      value: overview.interviewsToday ?? 0,
      hint: `${overview.upcomingInterviews ?? 0} upcoming`,
      icon: CalendarCheck,
      tone: "blue",
      to: "/dashboard/interviews?status=scheduled&when=today",
    },
    {
      title: "Applications to Review",
      value: overview.pendingSubmissions ?? 0,
      hint: `${overview.newSubmissions ?? 0} new this week`,
      icon: FileText,
      tone: "purple",
      to: "/dashboard/submissions?status=awaiting_review",
    },
    {
      title: "Quiet Jobs",
      value: overview.quietJobs ?? 0,
      hint: `of ${overview.activeJobs ?? 0} active, nothing new for 14 days`,
      icon: Moon,
      tone: "amber",
      to: "/dashboard/jobs?show=quiet",
    },
    {
      title: "Overdue Tasks",
      value: overview.overdueTasks ?? 0,
      icon: ListTodo,
      tone: overview.overdueTasks ? "red" : "green",
      to: "/dashboard/calendar?status=overdue",
    },
  ],
  vendor: ({ overview = {} }) => [
    {
      title: "Open Jobs",
      value: overview.availableJobs ?? 0,
      icon: Briefcase,
      tone: "green",
      to: "/dashboard/vendor/jobs",
    },
    {
      title: "In Progress",
      value: overview.activeSubmissions ?? 0,
      hint: `of ${overview.totalSubmissions ?? 0} submissions`,
      icon: Clock,
      tone: "amber",
      to: "/dashboard/vendor/submissions",
    },
    {
      title: "In Interviews",
      value: overview.inInterviews ?? 0,
      hint: overview.offers ? `${overview.offers} with an offer` : undefined,
      icon: CalendarCheck,
      tone: "blue",
      to: "/dashboard/vendor/submissions?status=interview_scheduled,interviewed",
    },
    {
      title: "Placements",
      value: overview.placements ?? 0,
      icon: Trophy,
      tone: "purple",
      to: "/dashboard/placements",
    },
  ],
  candidate: ({ overview = {}, nextInterview, profile }) => [
    {
      title: "Next Interview",
      value: nextInterview
        ? isToday(nextInterview.scheduled_at)
          ? `Today, ${formatTime(nextInterview.scheduled_at)}`
          : formatDateTime(nextInterview.scheduled_at)
        : "None planned",
      hint: nextInterview?.job_title,
      icon: CalendarCheck,
      tone: "blue",
      to: nextInterview ? `/dashboard/interviews/${nextInterview.id}` : "/dashboard/interviews",
    },
    {
      title: "Open Applications",
      value: overview.activeApplications ?? 0,
      hint: `of ${overview.totalApplications ?? 0}`,
      icon: FileText,
      tone: "purple",
      to: "/dashboard/my-submissions",
    },
    {
      title: "Offers",
      value: overview.offers ?? 0,
      hint: overview.offers ? "Waiting for your answer" : undefined,
      icon: Award,
      tone: "green",
      to: "/dashboard/my-submissions?status=offered",
    },
    {
      title: "Profile Complete",
      value: `${profile?.percent ?? 0}%`,
      icon: UserCheck,
      tone: profile?.percent === 100 ? "green" : "amber",
      to: "/dashboard/profile",
    },
  ],
};
