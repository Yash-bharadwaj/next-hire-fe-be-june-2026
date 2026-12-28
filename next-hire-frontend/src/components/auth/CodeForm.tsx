import { useEffect, useState, type FormEvent } from "react";
import { RefreshCw } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { AUTH_BUTTONS } from "@/components/auth/AuthCardLayout";
import type { AuthTheme } from "@/components/auth/AuthSplitLayout";
import { Button } from "@/components/ui/button";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { useAuth } from "@/contexts/AuthContext";
import { forgetSignupDrafts } from "@/hooks/useSignupDraft";
import { pageAfterSignIn } from "@/lib/signIn";
import { cn } from "@/lib/utils";

export const CODE_LENGTH = 6;
const RESEND_AFTER_SECONDS = 60;

interface CodeFormProps {
  email: string;
  signupToken?: string;
  /** No code has just gone out, so the person may ask for a new one straight away. */
  noCodeSent?: boolean;
  theme: AuthTheme;
  /** The form they came from, which still holds what they entered. */
  changeAddressAt?: string;
}

/** Asks for the code that was sent by email, and signs the person in with it. */
export const CodeForm = ({ email, signupToken, noCodeSent, theme, changeAddressAt }: CodeFormProps) => {
  const navigate = useNavigate();
  const { search } = useLocation();
  const { verifyOTP, resendOTP, isLoading } = useAuth();
  const [code, setCode] = useState("");
  const [waitSeconds, setWaitSeconds] = useState(noCodeSent ? 0 : RESEND_AFTER_SECONDS);
  const [isResending, setIsResending] = useState(false);

  useEffect(() => {
    if (waitSeconds === 0) return;
    const timer = setTimeout(() => setWaitSeconds(waitSeconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [waitSeconds]);

  const verify = async (otp: string) => {
    try {
      await verifyOTP({ email, otp, signupToken });
      forgetSignupDrafts();
      navigate(pageAfterSignIn(search), { replace: true });
    } catch {
      // verifyOTP() has already shown what went wrong.
      setCode("");
    }
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    verify(code);
  };

  const handleResend = async () => {
    setIsResending(true);
    try {
      await resendOTP({ email, signupToken });
      setWaitSeconds(RESEND_AFTER_SECONDS);
    } catch {
      // resendOTP() has already shown what went wrong.
    } finally {
      setIsResending(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="flex justify-center">
        <InputOTP
          aria-label="Verification Code"
          maxLength={CODE_LENGTH}
          value={code}
          onChange={setCode}
          onComplete={verify}
          disabled={isLoading}
        >
          <InputOTPGroup>
            {Array.from({ length: CODE_LENGTH }, (_, index) => (
              <InputOTPSlot key={index} index={index} className="h-11 w-11 text-lg" />
            ))}
          </InputOTPGroup>
        </InputOTP>
      </div>
      <Button
        type="submit"
        disabled={code.length !== CODE_LENGTH}
        loading={isLoading}
        className={cn("w-full font-semibold text-white", AUTH_BUTTONS[theme])}
      >
        Verify Email
      </Button>
      <div className="space-y-1 text-center text-sm text-muted-foreground">
        <p>Didn&apos;t receive the code? Check your spam folder.</p>
        {waitSeconds > 0 ? (
          <p>You can ask for a new one in {waitSeconds} seconds.</p>
        ) : (
          <Button type="button" variant="ghost" size="sm" onClick={handleResend} loading={isResending}>
            <RefreshCw />
            Resend Code
          </Button>
        )}
        {changeAddressAt && (
          <p>
            Wrong address?{" "}
            <Link to={changeAddressAt} state={{ isBack: true }} className="font-medium text-primary hover:underline">
              Use another one
            </Link>
          </p>
        )}
      </div>
    </form>
  );
};
