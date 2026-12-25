import { Building2, Handshake, Mail, Send, TrendingUp, User } from "lucide-react";
import { SignupPage, type SignupField } from "@/components/auth/SignupPage";
import { splitFullName } from "@/lib/signup";

const ROWS: SignupField[][] = [
  [
    { name: "companyName", label: "Company Name", icon: Building2, placeholder: "Acme Staffing" },
    { name: "contactName", label: "Your Name", icon: User, placeholder: "Jane Smith" },
  ],
  [{ name: "email", label: "Work Email", icon: Mail, type: "email", placeholder: "you@company.com" }],
];

const PITCH = {
  badge: { icon: Building2, label: "Staffing Vendor" },
  headline: ["Grow your", "staffing business."] as [string, string],
  text: "Access exclusive job listings, submit your candidates, and track placements in real time.",
  points: [
    { icon: Handshake, label: "Access vendor-eligible job listings" },
    { icon: Send, label: "Submit candidates with one click" },
    { icon: TrendingUp, label: "Track placements and earn commissions" },
  ],
};

const SignupVendor = () => (
  <SignupPage
    theme="vendor"
    pageTitle="Vendor Sign Up"
    title="Create Vendor Account"
    description="Set up your staffing agency profile"
    pitch={PITCH}
    rows={ROWS}
    mustAcceptTerms
    toAccount={({ companyName, contactName }) => ({
      role: "vendor",
      ...splitFullName(contactName),
      company_name: companyName.trim(),
      contact_name: contactName.trim(),
    })}
  />
);

export default SignupVendor;
