import { useEffect, useState, type FormEvent } from "react";
import { ArrowRight, Plus, Send, X } from "lucide-react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { AUTH_BUTTONS } from "@/components/auth/AuthCardLayout";
import { CompanySignupLayout } from "@/components/company/CompanySignupLayout";
import { Field } from "@/components/shared/Field";
import { IconButton } from "@/components/shared/IconButton";
import { OptionSelect } from "@/components/shared/OptionSelect";
import { FormSkeleton } from "@/components/Skeletons";
import { InvitationLink } from "@/components/team/InvitationDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAccess } from "@/hooks/useAccess";
import { useRoles } from "@/hooks/useTeam";
import { getErrorMessage } from "@/lib/errors";
import { pageAfterSignIn } from "@/lib/signIn";
import { isEmail } from "@/lib/signup";
import { cn } from "@/lib/utils";
import { teamService, type Invitation } from "@/services/teamService";

interface Colleague {
  key: number;
  first_name: string;
  email: string;
  /** Empty: the role that everybody starts with. */
  role_id: string;
  error?: string;
}

const nobody = (key: number): Colleague => ({ key, first_name: "", email: "", role_id: "" });
const isEmpty = ({ first_name, email }: Colleague) => !first_name.trim() && !email.trim();

const problemWith = ({ first_name, email }: Colleague) => {
  if (!first_name.trim()) return "Enter the first name";
  return isEmail(email) ? undefined : "Enter a valid email address";
};

/** The last step of a new company: its first colleagues. They can also be invited later, in the settings. */
const Welcome = () => {
  const navigate = useNavigate();
  const { search } = useLocation();
  const { may } = useAccess();
  const roles = useRoles().data?.roles;
  const [people, setPeople] = useState([nobody(1), nobody(2)]);
  const [invited, setInvited] = useState<Invitation[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    document.title = "Welcome | TNH";
  }, []);

  if (!may("team.manage")) return <Navigate to={pageAfterSignIn(search)} replace />;

  const goOn = () => navigate(pageAfterSignIn(search), { replace: true });
  const usual = roles?.find((role) => role.is_default)?.id ?? "";
  const change = (key: number, changes: Partial<Colleague>) =>
    setPeople((known) => known.map((one) => (one.key === key ? { ...one, error: undefined, ...changes } : one)));

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const wanted = people.filter((one) => !isEmpty(one)).map((one) => ({ ...one, error: problemWith(one) }));
    if (wanted.some(({ error }) => error)) return setPeople(wanted);

    setBusy(true);
    const sent: Invitation[] = [];
    const left: Colleague[] = [];
    // One after the other, so that the same address twice is noticed.
    for (const one of wanted) {
      const { first_name, email, role_id } = one;
      try {
        sent.push(
          await teamService.invite({ first_name: first_name.trim(), email: email.trim(), role_id: role_id || usual }),
        );
      } catch (error) {
        left.push({ ...one, error: getErrorMessage(error, "Couldn't invite this person") });
      }
    }
    setBusy(false);
    setInvited((known) => [...known, ...sent]);
    setPeople(left);
  };

  const hasSomeone = people.some((one) => !isEmpty(one));
  const isDone = invited.length > 0 && people.length === 0;
  return (
    <CompanySignupLayout
      step="team"
      title={isDone ? "Your Team Is Invited" : "Invite Your Team"}
      description={
        isDone
          ? "They choose a password with the link in their invitation, and then work in your company."
          : "They only see what is in your company. You can add more people at any time in Settings, under Users."
      }
    >
      {invited.length > 0 && (
        <ul className="space-y-3">
          {invited.map((invitation) => (
            <li key={invitation.id} className="space-y-2 rounded-lg border border-border p-3 text-sm">
              <p className="font-medium">
                {invitation.email}
                <span className="font-normal text-muted-foreground">
                  {invitation.sent
                    ? " has an email with the invitation"
                    : ": send this link yourself, the email didn't go out"}
                </span>
              </p>
              {!invitation.sent && <InvitationLink link={invitation.link} />}
            </li>
          ))}
        </ul>
      )}
      {!roles ? (
        <FormSkeleton label="Loading the roles" />
      ) : (
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          {people.map(({ key, first_name, email, role_id, error }, index) => (
            <fieldset key={key} className="space-y-1.5" aria-label={`Person ${index + 1}`}>
              <div className="grid grid-cols-[1fr_1.6fr] items-end gap-3 sm:grid-cols-[1fr_1.6fr_1.2fr_auto]">
                <Field label="First Name">
                  <Input
                    value={first_name}
                    onChange={({ target }) => change(key, { first_name: target.value })}
                    maxLength={60}
                    placeholder="Priya"
                  />
                </Field>
                <Field label="Email">
                  <Input
                    type="email"
                    value={email}
                    onChange={({ target }) => change(key, { email: target.value })}
                    placeholder="priya@company.com"
                  />
                </Field>
                <Field label="Role">
                  <OptionSelect
                    value={role_id || usual}
                    onChange={(id) => change(key, { role_id: id })}
                    options={roles.map(({ id, name }) => ({ value: id, label: name }))}
                  />
                </Field>
                <IconButton
                  label="Remove"
                  icon={X}
                  onClick={() => setPeople((known) => known.filter((one) => one.key !== key))}
                />
              </div>
              {error && (
                <p role="alert" className="text-xs text-red-600">
                  {error}
                </p>
              )}
            </fieldset>
          ))}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setPeople((known) => [...known, nobody(Math.max(0, ...known.map(({ key }) => key)) + 1)])}
          >
            <Plus />
            Add Another Person
          </Button>
          {invited.length > 0 && !hasSomeone ? (
            <Button
              type="button"
              onClick={goOn}
              className={cn("w-full font-semibold text-white", AUTH_BUTTONS.company)}
            >
              Open the App
              <ArrowRight />
            </Button>
          ) : (
            <div className="flex gap-3">
              <Button type="button" variant="outline" onClick={goOn} disabled={busy}>
                Skip for Now
              </Button>
              <Button
                type="submit"
                disabled={!hasSomeone}
                loading={busy}
                className={cn("flex-1 font-semibold text-white", AUTH_BUTTONS.company)}
              >
                {!busy && <Send />}
                Send Invitations
              </Button>
            </div>
          )}
        </form>
      )}
    </CompanySignupLayout>
  );
};

export default Welcome;
