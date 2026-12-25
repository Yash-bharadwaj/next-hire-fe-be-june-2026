import { CalendarCheck, ClipboardList, Mail, Phone, Search, User } from "lucide-react";
import { SignupPage, type SignupField } from "@/components/auth/SignupPage";
import { splitFullName } from "@/lib/signup";

const ROWS: SignupField[][] = [
  [{ name: "fullName", label: "Full Name", icon: User, placeholder: "Jane Doe" }],
  [
    { name: "email", label: "Email", icon: Mail, type: "email", placeholder: "you@email.com" },
    { name: "phone", label: "Phone", icon: Phone, type: "tel", placeholder: "+1 555 0000", optional: true },
  ],
];

const PITCH = {
  badge: { icon: User, label: "Candidate" },
  headline: ["Land your next", "opportunity."] as [string, string],
  text: "Discover great roles, submit your profile, and track your application every step of the way.",
  points: [
    { icon: Search, label: "Browse jobs matched to your skills" },
    { icon: ClipboardList, label: "Track every application in one place" },
    { icon: CalendarCheck, label: "Get notified for interviews instantly" },
  ],
};

const SignupCandidate = () => (
  <SignupPage
    theme="candidate"
    pageTitle="Candidate Sign Up"
    title="Create Your Account"
    description="Start your job search in seconds"
    pitch={PITCH}
    rows={ROWS}
    mustAcceptTerms
    toAccount={({ fullName, phone }) => ({
      role: "candidate",
      ...splitFullName(fullName),
      phone: phone?.trim() || undefined,
    })}
  />
);

export default SignupCandidate;
