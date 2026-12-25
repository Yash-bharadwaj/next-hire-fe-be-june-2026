import { useEffect, useState, type FormEvent } from "react";
import { CheckCircle, Circle, KeyRound } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { AUTH_BUTTONS, AuthCardLayout } from "@/components/auth/AuthCardLayout";
import { Field } from "@/components/shared/Field";
import { PasswordInput } from "@/components/shared/IconInput";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { MIN_PASSWORD_LENGTH } from "@/lib/signup";
import { cn } from "@/lib/utils";

const ResetPassword = () => {
  const navigate = useNavigate();
  const token = useSearchParams()[0].get("token");
  const { resetPassword, isLoading } = useAuth();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  useEffect(() => {
    if (token) return;
    toast.error("Invalid reset link");
    navigate("/auth/login");
  }, [token, navigate]);

  if (!token) return null;

  const rules = [
    { label: `At least ${MIN_PASSWORD_LENGTH} characters`, met: password.length >= MIN_PASSWORD_LENGTH },
    { label: "Passwords match", met: password !== "" && password === confirmPassword },
  ];

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    try {
      await resetPassword({ token, newPassword: password });
      toast.success("Password reset");
      navigate("/auth/login");
    } catch {
      // resetPassword() has already shown what went wrong.
    }
  };

  return (
    <AuthCardLayout
      icon={KeyRound}
      title="Reset Your Password"
      description="Enter your new password below"
      cardTitle="New Password"
      cardDescription="Choose a strong password for your account"
    >
      <form onSubmit={handleSubmit} className="space-y-6">
        <Field label="New Password" htmlFor="password">
          <PasswordInput
            id="password"
            placeholder="Enter new password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
        </Field>
        <Field label="Confirm Password" htmlFor="confirmPassword">
          <PasswordInput
            id="confirmPassword"
            placeholder="Confirm new password"
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            required
          />
        </Field>
        <ul className="space-y-1 text-xs text-muted-foreground">
          {rules.map(({ label, met }) => (
            <li key={label} className={cn("flex items-center gap-1.5", met && "text-green-700")}>
              {met ? <CheckCircle className="size-3.5" /> : <Circle className="size-3.5" />}
              {label}
            </li>
          ))}
        </ul>
        <Button
          type="submit"
          disabled={!rules.every(({ met }) => met)}
          loading={isLoading}
          className={cn("w-full font-semibold text-white", AUTH_BUTTONS.company)}
        >
          Reset Password
        </Button>
      </form>
    </AuthCardLayout>
  );
};

export default ResetPassword;
