import { BarChart3, Building2, Mail, Target, User, Users } from "lucide-react";
import { SignupPage, type SignupField } from "@/components/auth/SignupPage";

const ROWS: SignupField[][] = [
  [
    { name: "firstName", label: "First Name", icon: User, placeholder: "John" },
    { name: "lastName", label: "Last Name", icon: User, placeholder: "Doe", optional: true },
  ],
  [{ name: "companyName", label: "Company Name", icon: Building2, placeholder: "Acme Staffing" }],
  [{ name: "email", label: "Work Email", icon: Mail, type: "email", placeholder: "you@company.com" }],
];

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

const Signup = () => (
  <SignupPage
    theme="company"
    pageTitle="Sign Up"
    title="Create Your Account"
    description="Set up your company in seconds"
    pitch={PITCH}
    rows={ROWS}
    toAccount={({ firstName, lastName, companyName }) => ({
      role: "recruiter",
      first_name: firstName.trim(),
      last_name: lastName.trim(),
      company_name: companyName.trim(),
    })}
  />
);

export default Signup;
