import { Mail } from "lucide-react";
import { Navigate, useLocation } from "react-router-dom";
import { AuthCardLayout } from "@/components/auth/AuthCardLayout";
import type { AuthTheme } from "@/components/auth/AuthSplitLayout";
import { CODE_LENGTH, CodeForm } from "@/components/auth/CodeForm";
import { CompanySignupLayout } from "@/components/company/CompanySignupLayout";
import { Banner } from "@/components/shared/Banner";

/** What the page before this one passes along. */
export interface VerifyState {
  email?: string;
  signupToken?: string;
  message?: string;
  /** No code has just gone out, so the person may ask for a new one straight away. */
  noCodeSent?: boolean;
  theme?: AuthTheme;
  /** The form they came from, which still holds what they entered. */
  changeAddressAt?: string;
  /** On the way to a new company. */
  isNewCompany?: boolean;
}

const VerifyOTP = () => {
  const { search, state } = useLocation();
  const { email, message, noCodeSent, theme = "company", isNewCompany, ...rest } = (state ?? {}) as VerifyState;
  if (!email) return <Navigate to={`/auth/login${search}`} replace />;

  const description = (
    <>
      {noCodeSent ? "Enter the code for" : `We sent a ${CODE_LENGTH}-digit code to`}{" "}
      <span className="font-semibold text-foreground">{email}</span>
    </>
  );
  const form = (
    <CodeForm
      email={email}
      signupToken={rest.signupToken}
      noCodeSent={noCodeSent}
      theme={theme}
      changeAddressAt={rest.changeAddressAt}
    />
  );
  const notice = message && <Banner tone={noCodeSent ? "warning" : "success"}>{message}</Banner>;
  if (isNewCompany) {
    return (
      <CompanySignupLayout step="verify" title="Verify Your Email" description={description}>
        {noCodeSent && notice}
        {form}
      </CompanySignupLayout>
    );
  }
  return (
    <AuthCardLayout
      theme={theme}
      icon={Mail}
      title="Verify Your Email"
      description={description}
      notice={notice}
      cardTitle="Enter Verification Code"
    >
      {form}
    </AuthCardLayout>
  );
};

export default VerifyOTP;
