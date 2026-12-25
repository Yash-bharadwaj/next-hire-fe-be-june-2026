import { pageAfterSignIn } from "@/lib/signIn";
import { toast } from "sonner";
import { getErrorMessage } from "@/lib/errors";
import { AuthSplitLayout } from "@/components/auth/AuthSplitLayout";
import { Banner } from "@/components/shared/Banner";
import { Field } from "@/components/shared/Field";
import { IconInput, PasswordInput } from "@/components/shared/IconInput";
import { isAxiosError } from "axios";
import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Mail, ArrowRight, Users, Briefcase, TrendingUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";

const PITCH = {
  headline: ["Hire smarter,", "grow faster."] as [string, string],
  text: "The complete recruitment platform for agencies, corporates, and staffing firms.",
  points: [
    { icon: Briefcase, label: "Manage jobs & pipelines in one place" },
    { icon: Users, label: "Track candidates from sourcing to hire" },
    { icon: TrendingUp, label: "Real-time analytics and placement stats" },
  ],
};

export default function Login() {
  const navigate = useNavigate();
  const { login, isLoading } = useAuth();
  const { search } = useLocation();
  const wasSignedOut = new URLSearchParams(search).has("signed-out");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await login({ email, password });
      navigate(pageAfterSignIn(search), { replace: true });
    } catch (error) {
      if (getErrorMessage(error, "").includes("verify your email")) {
        navigate(`/auth/verify-otp${search}`, {
          state: {
            email,
            signupToken: isAxiosError(error) ? error.response?.data?.data?.signupToken : undefined,
            noCodeSent: true,
            message: "Please verify your email before logging in",
          },
        });
        return;
      }
      toast.error(getErrorMessage(error, "Couldn't sign you in"));
    }
  };

  return (
    <AuthSplitLayout
      pitch={PITCH}
      title="Welcome back"
      description="Sign in to your account to continue"
      question="Don't have an account?"
      footer={
        <div className="grid grid-cols-3 gap-2">
          {[
            { label: "Company", to: "/auth/signup" },
            { label: "Candidate", to: "/auth/signup-candidate" },
            { label: "Vendor", to: "/auth/signup-vendor" },
          ].map(({ label, to }) => (
            <Link
              key={label}
              to={to + search}
              className="flex items-center justify-center h-9 rounded-lg border border-border text-xs font-medium text-muted-foreground hover:border-green-400 hover:text-green-700 hover:bg-green-50 transition-all duration-200"
            >
              {label}
            </Link>
          ))}
        </div>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        {wasSignedOut && <Banner>Your sign-in has ended. Please sign in again.</Banner>}
        <Field label="Email address" htmlFor="email">
          <IconInput
            icon={Mail}
            id="email"
            type="email"
            placeholder="you@company.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </Field>

        <Field
          label="Password"
          htmlFor="password"
          labelAction={
            <Link
              to="/forgot-password"
              className="text-xs text-green-600 hover:text-green-700 font-medium transition-colors"
            >
              Forgot password?
            </Link>
          }
        >
          <PasswordInput
            id="password"
            placeholder="Enter your password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </Field>

        <Button
          type="submit"
          className="w-full h-11 bg-green-600 hover:bg-green-700 text-white font-semibold rounded-lg shadow-sm transition-all duration-200 flex items-center justify-center gap-2 group"
          loading={isLoading}
        >
          Sign in <ArrowRight className="size-4 group-hover:translate-x-0.5 transition-transform" />
        </Button>
      </form>
    </AuthSplitLayout>
  );
}
