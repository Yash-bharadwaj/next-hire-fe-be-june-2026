import type { ReactNode } from "react";
import { CheckCircle, Circle } from "lucide-react";
import { Field } from "@/components/shared/Field";
import { PasswordInput } from "@/components/shared/IconInput";
import { MIN_PASSWORD_LENGTH } from "@/lib/signup";
import { cn } from "@/lib/utils";

export interface ChosenPassword {
  password: string;
  confirmation: string;
}

const rulesOf = ({ password, confirmation }: ChosenPassword) => [
  { label: `At least ${MIN_PASSWORD_LENGTH} characters`, met: password.length >= MIN_PASSWORD_LENGTH },
  { label: "Passwords match", met: password !== "" && password === confirmation },
];

export const isGoodPassword = (chosen: ChosenPassword) => rulesOf(chosen).every(({ met }) => met);

interface ChoosePasswordProps {
  value: ChosenPassword;
  onChange: (value: ChosenPassword) => void;
  label?: string;
  hint?: ReactNode;
}

/** A password, typed twice, with what it still needs. */
export const ChoosePassword = ({ value, onChange, label = "Password", hint }: ChoosePasswordProps) => (
  <>
    <Field label={label} htmlFor="password" hint={hint}>
      <PasswordInput
        id="password"
        autoComplete="new-password"
        placeholder="Choose a password"
        value={value.password}
        onChange={(event) => onChange({ ...value, password: event.target.value })}
        required
      />
    </Field>
    <Field label="Confirm Password" htmlFor="confirmPassword">
      <PasswordInput
        id="confirmPassword"
        autoComplete="new-password"
        placeholder="Type it again"
        value={value.confirmation}
        onChange={(event) => onChange({ ...value, confirmation: event.target.value })}
        required
      />
    </Field>
    <ul className="space-y-1 text-xs text-muted-foreground">
      {rulesOf(value).map(({ label, met }) => (
        <li key={label} className={cn("flex items-center gap-1.5", met && "text-green-700")}>
          {met ? <CheckCircle className="size-3.5" /> : <Circle className="size-3.5" />}
          {label}
        </li>
      ))}
    </ul>
  </>
);
