import { useEffect, useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { AUTH_BUTTONS } from "@/components/auth/AuthCardLayout";
import { SignupFooter } from "@/components/auth/SignupPage";
import { CompanyFields } from "@/components/company/CompanyFields";
import { CompanySignupLayout } from "@/components/company/CompanySignupLayout";
import { Field, OptionalLabel } from "@/components/shared/Field";
import { PasswordInput } from "@/components/shared/IconInput";
import { PhoneInput } from "@/components/shared/PhoneInput";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/contexts/AuthContext";
import { useSignupDraft } from "@/hooks/useSignupDraft";
import { findCompanyErrors, NO_DETAILS } from "@/lib/company";
import { getFieldErrors } from "@/lib/errors";
import { findPhoneProblem } from "@/lib/phone";
import { afterCompanySignUp, findSignupErrors } from "@/lib/signup";
import { cn } from "@/lib/utils";

const NOBODY = { firstName: "", lastName: "", jobTitle: "", phone: "", email: "" };
const NO_PASSWORD = { password: "", confirmPassword: "" };

/** Signs up a company: what it is, who looks after it, the code by email, and then its first colleagues. */
const Signup = () => {
  const navigate = useNavigate();
  const { search, pathname, state } = useLocation();
  const { signup, isLoading } = useAuth();
  const [{ company, contact }, changeDraft] = useSignupDraft("company", { company: NO_DETAILS, contact: NOBODY });
  const [secret, setSecret] = useState(NO_PASSWORD);
  const [step, setStep] = useState<"company" | "contact">(state?.isBack ? "contact" : "company");
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    document.title = "Sign Up | TNH";
  }, []);

  const solved = (names: string[]) =>
    setErrors((known) => Object.fromEntries(Object.entries(known).filter(([name]) => !names.includes(name))));

  const changeContact = (changes: Partial<typeof NOBODY>) => {
    changeDraft({ contact: { ...contact, ...changes } });
    solved(Object.keys(changes));
  };
  const bind = (name: keyof typeof NOBODY) => ({
    value: contact[name],
    onChange: (event: { target: { value: string } }) => changeContact({ [name]: event.target.value }),
  });
  const bindSecret = (name: keyof typeof NO_PASSWORD) => ({
    value: secret[name],
    onChange: (event: { target: { value: string } }) => {
      setSecret({ ...secret, [name]: event.target.value });
      solved([name]);
    },
  });

  const handleCompany = (event: FormEvent) => {
    event.preventDefault();
    const found = findCompanyErrors(company, ["name", "industry", "size", "country"]);
    setErrors(found);
    if (Object.keys(found).length === 0) setStep("contact");
  };

  const handleContact = async (event: FormEvent) => {
    event.preventDefault();
    const found = findSignupErrors({ ...contact, ...secret }, ["firstName", "email"]);
    const phone = contact.phone && findPhoneProblem(contact.phone);
    if (phone) found.phone = phone;
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    const { name, ...details } = company;
    const email = contact.email.trim();
    try {
      const { emailSent, signupToken } = await signup({
        role: "recruiter",
        email,
        password: secret.password,
        first_name: contact.firstName.trim(),
        last_name: contact.lastName.trim(),
        job_title: contact.jobTitle.trim(),
        phone: contact.phone,
        company_name: name.trim(),
        company: details,
      });
      navigate(`/auth/verify-otp${afterCompanySignUp(search)}`, {
        state: {
          email,
          signupToken,
          isNewCompany: true,
          noCodeSent: emailSent === false,
          message: emailSent === false ? "We couldn't send the email. Ask for a new code below." : undefined,
          changeAddressAt: pathname + search,
        },
      });
    } catch (error) {
      // What isn't about one of the fields has been shown already.
      setErrors(getFieldErrors(error));
    }
  };

  if (step === "company") {
    return (
      <CompanySignupLayout
        step="company"
        title="Tell Us About Your Company"
        description="You can change all of this later in the settings."
        question="Already have an account?"
        footer={<SignupFooter theme="company" />}
      >
        <form onSubmit={handleCompany} noValidate className="space-y-5">
          <CompanyFields
            value={company}
            onChange={(changes) => {
              changeDraft({ company: { ...company, ...changes } });
              solved(Object.keys(changes));
            }}
            errors={errors}
          />
          <Button type="submit" className={cn("w-full font-semibold text-white", AUTH_BUTTONS.company)}>
            Continue
            <ArrowRight />
          </Button>
        </form>
      </CompanySignupLayout>
    );
  }

  return (
    <CompanySignupLayout
      step="contact"
      title="Who Looks After It?"
      description={`You will be the administrator of ${company.name.trim()}.`}
      question="Already have an account?"
      footer={<SignupFooter theme="company" />}
    >
      <form onSubmit={handleContact} noValidate className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="First Name" required error={errors.firstName}>
            <Input placeholder="John" maxLength={60} autoFocus {...bind("firstName")} />
          </Field>
          <Field label={<OptionalLabel>Last Name</OptionalLabel>}>
            <Input placeholder="Doe" maxLength={60} {...bind("lastName")} />
          </Field>
          <Field label={<OptionalLabel>Job Title</OptionalLabel>}>
            <Input placeholder="Managing Director" maxLength={100} {...bind("jobTitle")} />
          </Field>
          <Field label={<OptionalLabel>Your Phone</OptionalLabel>} error={errors.phone}>
            <PhoneInput value={contact.phone} onChange={(phone) => changeContact({ phone })} />
          </Field>
          <Field
            label="Work Email"
            required
            error={errors.email}
            hint="We send a code to this address."
            className="sm:col-span-2"
          >
            <Input type="email" placeholder="you@company.com" autoComplete="email" {...bind("email")} />
          </Field>
          <Field label="Password" required error={errors.password}>
            <PasswordInput placeholder="Min. 8 characters" autoComplete="new-password" {...bindSecret("password")} />
          </Field>
          <Field label="Confirm Password" required error={errors.confirmPassword}>
            <PasswordInput placeholder="Repeat it" autoComplete="new-password" {...bindSecret("confirmPassword")} />
          </Field>
        </div>
        <div className="flex gap-3">
          <Button type="button" variant="outline" onClick={() => setStep("company")} disabled={isLoading}>
            <ArrowLeft />
            Back
          </Button>
          <Button
            type="submit"
            loading={isLoading}
            className={cn("flex-1 font-semibold text-white", AUTH_BUTTONS.company)}
          >
            Create Account
            <ArrowRight />
          </Button>
        </div>
      </form>
    </CompanySignupLayout>
  );
};

export default Signup;
