import { useState, type FormEvent } from "react";
import { KeyRound, Mail } from "lucide-react";
import { AUTH_BUTTONS, AuthCardLayout } from "@/components/auth/AuthCardLayout";
import { Field } from "@/components/shared/Field";
import { IconInput } from "@/components/shared/IconInput";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { cn } from "@/lib/utils";

const ForgotPassword = () => {
  const { forgotPassword, isLoading } = useAuth();
  const [email, setEmail] = useState("");
  const [isSent, setIsSent] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    try {
      await forgotPassword({ email: email.trim() });
      setIsSent(true);
    } catch {
      // forgotPassword() has already shown what went wrong.
    }
  };

  if (isSent) {
    return (
      <AuthCardLayout
        icon={Mail}
        title="Check your email"
        description={`If ${email.trim()} has an account, a link to reset the password is on its way.`}
      >
        <div className="space-y-4 text-center">
          <p className="text-sm text-muted-foreground">
            Didn&apos;t receive the email? Check your spam folder or try again.
          </p>
          <Button variant="outline" className="w-full" onClick={() => setIsSent(false)}>
            Try different email
          </Button>
        </div>
      </AuthCardLayout>
    );
  }

  return (
    <AuthCardLayout
      icon={KeyRound}
      title="Forgot your password?"
      description="No worries, we'll send you reset instructions"
      cardTitle="Reset Password"
      cardDescription="Enter your email address and we'll send you a link to reset your password"
    >
      <form onSubmit={handleSubmit} className="space-y-6">
        <Field label="Email address" htmlFor="email">
          <IconInput
            icon={Mail}
            id="email"
            type="email"
            placeholder="Enter your email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
        </Field>
        <Button
          type="submit"
          disabled={!email.trim()}
          loading={isLoading}
          className={cn("w-full font-semibold text-white", AUTH_BUTTONS.company)}
        >
          Send reset instructions
        </Button>
      </form>
    </AuthCardLayout>
  );
};

export default ForgotPassword;
