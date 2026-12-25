import { useEffect, useState, type FormEvent } from "react";
import { ArrowRight, type LucideIcon } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { AuthSplitLayout, type AuthPitch, type AuthTheme } from "@/components/auth/AuthSplitLayout";
import { CheckField } from "@/components/shared/CheckField";
import { Field } from "@/components/shared/Field";
import { IconInput, PasswordInput } from "@/components/shared/IconInput";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { findSignupErrors } from "@/lib/signup";
import { cn } from "@/lib/utils";
import type { SignupRequest } from "@/types/auth";

const FORM_THEMES: Record<AuthTheme, { button: string; link: string; hover: string }> = {
  company: {
    button: "bg-green-600 hover:bg-green-700",
    link: "text-green-600 hover:text-green-700",
    hover: "hover:text-green-600",
  },
  vendor: {
    button: "bg-vendor-600 hover:bg-vendor-700",
    link: "text-vendor-800 hover:text-vendor-900",
    hover: "hover:text-vendor-800",
  },
  candidate: {
    button: "bg-candidate-600 hover:bg-candidate-700",
    link: "text-candidate-600 hover:text-candidate-700",
    hover: "hover:text-candidate-600",
  },
};

const ACCOUNT_KINDS: { theme: AuthTheme; label: string; to: string }[] = [
  { theme: "company", label: "Company", to: "/auth/signup" },
  { theme: "candidate", label: "Candidate", to: "/auth/signup-candidate" },
  { theme: "vendor", label: "Vendor", to: "/auth/signup-vendor" },
];

export interface SignupField {
  name: string;
  label: string;
  icon: LucideIcon;
  type?: "text" | "email" | "tel";
  placeholder: string;
  optional?: boolean;
}

interface SignupPageProps {
  theme: AuthTheme;
  /** The browser tab. */
  pageTitle: string;
  title: string;
  description: string;
  pitch: AuthPitch;
  /** One list per line of the form. The passwords come below. */
  rows: SignupField[][];
  mustAcceptTerms?: boolean;
  /** Everything but the email address and password. */
  toAccount: (values: Record<string, string>) => Omit<SignupRequest, "email" | "password">;
}

/** Creates an account of one kind, then asks for the code that was sent by email. */
export const SignupPage = ({
  theme,
  pageTitle,
  title,
  description,
  pitch,
  rows,
  mustAcceptTerms = false,
  toAccount,
}: SignupPageProps) => {
  const navigate = useNavigate();
  // Holds the page to open once the account is there.
  const { search } = useLocation();
  const { signup } = useAuth();
  const [values, setValues] = useState<Record<string, string>>({});
  const [accepted, setAccepted] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const { button, link, hover } = FORM_THEMES[theme];

  useEffect(() => {
    document.title = `${pageTitle} | TNH`;
  }, [pageTitle]);

  const clearError = (name: string) => setErrors(({ [name]: _solved, ...others }) => others);
  const bind = (name: string) => ({
    id: name,
    value: values[name] ?? "",
    onChange: (event: { target: { value: string } }) => {
      setValues((known) => ({ ...known, [name]: event.target.value }));
      clearError(name);
    },
  });

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const required = rows.flat().filter(({ optional }) => !optional);
    const found = findSignupErrors(
      values,
      required.map(({ name }) => name),
    );
    if (mustAcceptTerms && !accepted) {
      found.terms = "You must accept the terms";
      toast.error("Accept the terms to continue");
    }
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setBusy(true);
    try {
      const email = values.email.trim();
      const { emailSent, signupToken } = await signup({ ...toAccount(values), email, password: values.password });
      const emailFailed = emailSent === false;
      navigate(`/auth/verify-otp${search}`, {
        state: {
          email,
          signupToken,
          theme,
          noCodeSent: emailFailed,
          message: emailFailed
            ? "We couldn't send the email. Ask for a new code below."
            : "Please check your email for the verification code.",
        },
      });
    } catch {
      // signup() has already shown what went wrong.
    } finally {
      setBusy(false);
    }
  };

  const otherKinds = ACCOUNT_KINDS.filter((kind) => kind.theme !== theme);
  return (
    <AuthSplitLayout
      theme={theme}
      pitch={pitch}
      title={title}
      description={description}
      question="Already have an account?"
      footer={
        <div className="flex items-center justify-between text-sm">
          <Link to={`/auth/login${search}`} className={cn("font-medium transition-colors", link)}>
            Sign in
          </Link>
          <p className="flex items-center gap-3 text-xs text-muted-foreground">
            Sign up as
            {otherKinds.map(({ label, to }) => (
              <Link key={to} to={to + search} className={cn("font-medium transition-colors", hover)}>
                {label}
              </Link>
            ))}
          </p>
        </div>
      }
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {rows.map((row) => (
          <div key={row[0].name} className={cn("grid gap-3", row.length > 1 && "grid-cols-2")}>
            {row.map(({ name, label, icon, type, placeholder, optional }) => (
              <Field
                key={name}
                label={
                  <>
                    {label} {optional && <span className="font-normal text-muted-foreground">(opt.)</span>}
                  </>
                }
                htmlFor={name}
                error={errors[name]}
              >
                <IconInput icon={icon} type={type} placeholder={placeholder} {...bind(name)} />
              </Field>
            ))}
          </div>
        ))}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Password" htmlFor="password" error={errors.password}>
            <PasswordInput placeholder="Min. 8 chars" {...bind("password")} />
          </Field>
          <Field label="Confirm" htmlFor="confirmPassword" error={errors.confirmPassword}>
            <PasswordInput placeholder="Repeat" {...bind("confirmPassword")} />
          </Field>
        </div>
        {mustAcceptTerms && (
          <CheckField
            checked={accepted}
            onChange={(checked) => {
              setAccepted(checked);
              clearError("terms");
            }}
            error={errors.terms}
            label={
              <>
                I agree to the <span className={cn("font-medium", link)}>Terms</span> and{" "}
                <span className={cn("font-medium", link)}>Privacy Policy</span>
              </>
            }
          />
        )}
        <Button type="submit" className={cn("group w-full font-semibold text-white", button)} loading={busy}>
          Create account
          <ArrowRight className="transition-transform group-hover:translate-x-0.5" />
        </Button>
      </form>
    </AuthSplitLayout>
  );
};
