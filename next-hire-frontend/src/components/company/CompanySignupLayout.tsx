import type { ReactNode } from "react";
import { BarChart3, Building2, MailCheck, Target, UserRound, Users } from "lucide-react";
import { AuthSplitLayout } from "@/components/auth/AuthSplitLayout";
import { Stepper } from "@/components/shared/Stepper";

const PITCH = {
  badge: { icon: Building2, label: "Recruiter / Company" },
  headline: ["Build your dream", "team faster."] as [string, string],
  text: "Post jobs, manage your hiring pipeline, and close placements, all from one platform.",
  points: [
    { icon: Target, label: "Post jobs and attract top talent" },
    { icon: Users, label: "Manage candidates across all stages" },
    { icon: BarChart3, label: "Track placements and commissions" },
  ],
};

export const COMPANY_STEPS = [
  { key: "company", title: "Company", icon: Building2 },
  { key: "contact", title: "Contact", icon: UserRound },
  { key: "verify", title: "Verify Email", icon: MailCheck },
  { key: "team", title: "Your Team", icon: Users },
] as const;

export type CompanyStep = (typeof COMPANY_STEPS)[number]["key"];

interface CompanySignupLayoutProps {
  step: CompanyStep;
  title: string;
  description: ReactNode;
  question?: string;
  footer?: ReactNode;
  children: ReactNode;
}

/** One step on the way to a new company, from its name to its first colleagues. */
export const CompanySignupLayout = ({ step, ...page }: CompanySignupLayoutProps) => (
  <AuthSplitLayout
    isWide
    pitch={PITCH}
    above={<Stepper steps={[...COMPANY_STEPS]} current={COMPANY_STEPS.findIndex(({ key }) => key === step)} />}
    {...page}
  />
);
