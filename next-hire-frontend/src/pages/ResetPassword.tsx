import { useEffect, useState, type FormEvent } from "react";
import { KeyRound } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { AUTH_BUTTONS, AuthCardLayout } from "@/components/auth/AuthCardLayout";
import { ChoosePassword, isGoodPassword } from "@/components/auth/ChoosePassword";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { cn } from "@/lib/utils";

const ResetPassword = () => {
  const navigate = useNavigate();
  const token = useSearchParams()[0].get("token");
  const { resetPassword, isLoading } = useAuth();
  const [chosen, setChosen] = useState({ password: "", confirmation: "" });

  useEffect(() => {
    if (token) return;
    toast.error("Invalid reset link");
    navigate("/auth/login");
  }, [token, navigate]);

  if (!token) return null;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    try {
      await resetPassword({ token, newPassword: chosen.password });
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
        <ChoosePassword label="New Password" value={chosen} onChange={setChosen} />
        <Button
          type="submit"
          disabled={!isGoodPassword(chosen)}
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
