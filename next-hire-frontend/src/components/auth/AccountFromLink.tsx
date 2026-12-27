import { useState, type FormEvent, type ReactNode } from "react";
import { Link2Off, type LucideIcon } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { AUTH_BUTTONS, AuthCardLayout } from "@/components/auth/AuthCardLayout";
import { ChoosePassword, isGoodPassword } from "@/components/auth/ChoosePassword";
import { Field, OptionalLabel } from "@/components/shared/Field";
import { FormSkeleton } from "@/components/Skeletons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/contexts/AuthContext";
import { useApiQuery } from "@/hooks/useApiQuery";
import { getErrorMessage } from "@/lib/errors";
import { cn } from "@/lib/utils";
import type { LoginResponse, NewAccountRequest } from "@/types/auth";

interface LinkAccount {
  first_name: string;
  last_name: string;
  email: string;
}

interface AccountFromLinkProps {
  icon: LucideIcon;
  title: string;
  description: string;
  confirmText: string;
  welcome: string;
  /** Checks the link and gives back what is known of the person. */
  read: (key: string) => Promise<{ [Field in keyof LinkAccount]?: string | null }>;
  open: (account: NewAccountRequest & { email: string }) => Promise<LoginResponse>;
  /** The address belongs to the link, so it can't be changed. */
  hasFixedEmail?: boolean;
  passwordHint?: ReactNode;
}

/** The page behind a link that opens an account: its owner checks their name and chooses a password. */
export const AccountFromLink = ({
  icon,
  title,
  description,
  confirmText,
  welcome,
  read,
  open,
  hasFixedEmail,
  passwordHint,
}: AccountFromLinkProps) => {
  const navigate = useNavigate();
  const key = useSearchParams()[0].get("key") ?? "";
  const { enterWith } = useAuth();
  const [busy, setBusy] = useState(false);
  const known = useApiQuery({
    key: ["account-link", title],
    load: () => read(key),
    // Signing in empties what is known, and the link is used up by then.
    enabled: !busy,
    failureMessage: "This link isn't valid",
    missingShownByPage: true,
    forgets: true,
  });
  const [typed, setTyped] = useState<Partial<LinkAccount>>({});
  const [chosen, setChosen] = useState({ password: "", confirmation: "" });

  if (known.missing) {
    return (
      <AuthCardLayout icon={Link2Off} title="This Link Doesn't Work" description={known.error}>
        <p className="text-center text-sm text-muted-foreground">
          If you have an account already, sign in with your email address and password.
        </p>
      </AuthCardLayout>
    );
  }

  const values: LinkAccount = {
    first_name: typed.first_name ?? known.data?.first_name ?? "",
    last_name: typed.last_name ?? known.data?.last_name ?? "",
    email: typed.email ?? known.data?.email ?? "",
  };
  const isComplete = !!values.first_name.trim() && !!values.email.trim() && isGoodPassword(chosen);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      await enterWith(() => open({ ...values, key, password: chosen.password }));
      toast.success(welcome);
      navigate("/dashboard", { replace: true });
    } catch (error) {
      toast.error(getErrorMessage(error, "Couldn't open the account"));
      setBusy(false);
    }
  };

  const renderInput = (name: keyof LinkAccount, label: string, { isFixed = false, isOptional = false } = {}) => (
    <Field label={isOptional ? <OptionalLabel>{label}</OptionalLabel> : label}>
      <Input
        type={name === "email" ? "email" : "text"}
        value={values[name]}
        disabled={isFixed}
        required={!isOptional}
        onChange={(event) => setTyped({ ...typed, [name]: event.target.value })}
      />
    </Field>
  );

  return (
    <AuthCardLayout icon={icon} title={title} description={description}>
      {known.loading ? (
        <FormSkeleton label="Checking the link" />
      ) : (
        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            {renderInput("first_name", "First Name")}
            {renderInput("last_name", "Last Name", { isOptional: true })}
          </div>
          {renderInput("email", "Email", { isFixed: hasFixedEmail })}
          <ChoosePassword value={chosen} onChange={setChosen} hint={passwordHint} />
          <Button
            type="submit"
            disabled={!isComplete}
            loading={busy}
            className={cn("w-full font-semibold text-white", AUTH_BUTTONS.company)}
          >
            {confirmText}
          </Button>
        </form>
      )}
    </AuthCardLayout>
  );
};
