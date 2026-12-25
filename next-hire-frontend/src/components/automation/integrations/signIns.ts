import type { SignIn } from "@/services/connectionTypes";

/** The ways to sign in, with what each asks for. The name of the key or password comes first. */
export const SIGN_INS: Record<SignIn["type"], { label: string; secret?: string; hint?: string }> = {
  none: { label: "It doesn't ask for anything" },
  bearer: { label: "With a token", secret: "Token", hint: "Often called an API token or access token." },
  header: { label: "With a key in a header", secret: "Key" },
  query: { label: "With a key in the address", secret: "Key" },
  basic: { label: "With a user name and password", secret: "Password" },
  client: { label: "With a client ID and secret (OAuth)", secret: "Client secret" },
};

export const signInLabel = (type: SignIn["type"] = "none") => (type === "none" ? "None" : SIGN_INS[type].label);

/** What a way to sign in starts with. */
export const emptySignIn = (type: SignIn["type"]): SignIn =>
  type === "header" ? { type, name: "Authorization" } : { type };

/** Whether something is still missing. `isStored`: the server has the key already. */
export const isSignInComplete = (signIn: SignIn, secret: string, isStored: boolean) => {
  if (signIn.type === "none") return true;
  if (!secret.trim() && !isStored) return false;
  switch (signIn.type) {
    case "header":
    case "query":
      return !!signIn.name?.trim();
    case "basic":
      return !!signIn.username?.trim();
    case "client":
      return !!signIn.token_url?.trim() && !!signIn.client_id?.trim();
    default:
      return true;
  }
};
