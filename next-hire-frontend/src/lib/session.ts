import type { User } from "@/types/auth";

/**
 * The sign-in of this browser, which all its tabs share. The account comes
 * last, because other tabs look at everything once that has changed.
 */
export interface Session {
  token: string;
  refreshToken: string;
  user: User;
}

const TOKEN = "token";
const REFRESH_TOKEN = "refreshToken";
const USER = "user";
/** Waits here for whoever opened the demo data, until they go back. */
const OWN_SESSION = "ownSession";

const parse = <Value>(text: string | null): Value | null => {
  try {
    return text ? (JSON.parse(text) as Value) : null;
  } catch (error) {
    console.error("The stored sign-in can't be read:", error);
    return null;
  }
};

export const storedToken = () => localStorage.getItem(TOKEN);
export const storedRefreshToken = () => localStorage.getItem(REFRESH_TOKEN);
export const storedUser = () => parse<User>(localStorage.getItem(USER));

export const saveUser = (user: User) => localStorage.setItem(USER, JSON.stringify(user));

export const saveTokens = ({ token, refreshToken }: Pick<Session, "token" | "refreshToken">) => {
  localStorage.setItem(TOKEN, token);
  localStorage.setItem(REFRESH_TOKEN, refreshToken);
};

const save = (session: Session) => {
  saveTokens(session);
  saveUser(session.user);
};

/** After signing in. Nobody's sign-in from before is left. */
export const startSession = (session: Session) => {
  localStorage.removeItem(OWN_SESSION);
  save(session);
};

export const endSession = () =>
  [OWN_SESSION, TOKEN, REFRESH_TOKEN, USER].forEach((key) => localStorage.removeItem(key));

export const startDemo = (demo: Session) => {
  const own = { token: storedToken(), refreshToken: storedRefreshToken(), user: storedUser() };
  localStorage.setItem(OWN_SESSION, JSON.stringify(own));
  save(demo);
};

/** Whether this person came to the demo data from data of their own. */
export const hasOwnSession = () => localStorage.getItem(OWN_SESSION) !== null;

export const endDemo = () => {
  const own = parse<Session>(localStorage.getItem(OWN_SESSION));
  if (own) startSession(own);
  else endSession();
};

/** Whether another tab went on as somebody else, or with other data, so that what this one shows is no longer theirs. */
export const isSomeoneElse = (shown: User, stored: User | null) =>
  !!stored && (stored.id !== shown.id || !!stored.is_demo !== !!shown.is_demo);
