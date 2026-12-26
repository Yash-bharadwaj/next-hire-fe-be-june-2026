import { Field } from "@/components/shared/Field";
import { OptionSelect } from "@/components/shared/OptionSelect";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { SignIn } from "@/services/connectionTypes";
import type { Integration } from "@/services/integrationService";
import { emptySignIn, SIGN_INS } from "./signIns";

interface SignInFieldsProps {
  value: SignIn;
  onChange: (value: SignIn) => void;
  secret: string;
  onSecret: (secret: string) => void;
  /** The server has a key for this way to sign in already. */
  isStored: boolean;
  /** The one way in that a ready-made integration has, with its own words. */
  only?: Integration["sign_in"];
}

/** How to sign in at another system. */
export const SignInFields = ({ value, onChange, secret, onSecret, isStored, only }: SignInFieldsProps) => {
  const { type } = value;
  const { secret: secretLabel, hint } = SIGN_INS[type];
  const text = (
    name: Exclude<keyof SignIn, "type">,
    label: string,
    more: { placeholder?: string; hint?: string; isOptional?: boolean; inputMode?: "url" } = {},
  ) => (
    <Field label={label} required={!more.isOptional} hint={more.hint}>
      <Input
        value={value[name] ?? ""}
        onChange={({ target }) => onChange({ ...value, [name]: target.value })}
        placeholder={more.placeholder}
        inputMode={more.inputMode}
        autoComplete="off"
        spellCheck={false}
      />
    </Field>
  );
  if (only?.type === "none") return null;
  return (
    <>
      {!only && (
        <Field label="Authentication">
          <OptionSelect
            value={type}
            onChange={(next) => onChange(emptySignIn(next))}
            options={(Object.keys(SIGN_INS) as SignIn["type"][]).map((key) => ({
              value: key,
              label: SIGN_INS[key].label,
            }))}
          />
        </Field>
      )}
      {type !== "none" && (
        <div className={cn("grid gap-4", type !== "bearer" && "sm:grid-cols-2")}>
          {type === "header" && text("name", "Name of the header", { placeholder: "X-Api-Key" })}
          {type === "query" && text("name", "Name in the address", { placeholder: "api_key" })}
          {type === "basic" && text("username", only?.username_label ?? "User name")}
          {type === "client" && (
            <>
              {text("token_url", "Address for signing in", {
                placeholder: "https://example.com/oauth/token",
                inputMode: "url",
              })}
              {text("client_id", "Client ID")}
              {text("scope", "Scope", { isOptional: true, hint: "Only if the system asks for one." })}
            </>
          )}
          <Field
            label={only?.secret_label ?? secretLabel}
            required={!isStored}
            hint={isStored ? "Leave empty to keep the current one" : (hint ?? "Kept encrypted")}
          >
            <Input
              type="password"
              value={secret}
              onChange={({ target }) => onSecret(target.value)}
              placeholder={type === "header" && value.name === "Authorization" ? "Bearer …" : undefined}
              autoComplete="new-password"
            />
          </Field>
        </div>
      )}
    </>
  );
};
