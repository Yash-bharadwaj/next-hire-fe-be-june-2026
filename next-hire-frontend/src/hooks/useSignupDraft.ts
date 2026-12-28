import { useCallback, useState } from "react";

const PREFIX = "signup:";

const read = <T extends object>(kind: string, empty: T): T => {
  try {
    return { ...empty, ...JSON.parse(sessionStorage.getItem(PREFIX + kind) ?? "{}") };
  } catch {
    return empty;
  }
};

/**
 * What someone has entered to sign up, kept for this tab until the account is
 * there: whoever comes back from the code, or reloads the page, goes on where
 * they were. Passwords don't belong in here.
 */
export const useSignupDraft = <T extends object>(kind: string, empty: T) => {
  const [draft, setDraft] = useState(() => read(kind, empty));
  const change = useCallback(
    (changes: Partial<T>) =>
      setDraft((known) => {
        const next = { ...known, ...changes };
        try {
          sessionStorage.setItem(PREFIX + kind, JSON.stringify(next));
        } catch {
          // Without storage it is only kept as long as the page is open.
        }
        return next;
      }),
    [kind],
  );
  return [draft, change] as const;
};

export const forgetSignupDrafts = () =>
  Object.keys(sessionStorage)
    .filter((key) => key.startsWith(PREFIX))
    .forEach((key) => sessionStorage.removeItem(key));
