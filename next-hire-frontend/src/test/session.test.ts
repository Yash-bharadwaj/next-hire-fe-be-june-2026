import { beforeEach, describe, expect, it } from "vitest";
import {
  endDemo,
  endSession,
  hasOwnSession,
  isSomeoneElse,
  startDemo,
  startSession,
  storedRefreshToken,
  storedToken,
  storedUser,
  type Session,
} from "@/lib/session";

const session = (name: string, is_demo = false) =>
  ({ token: `${name}-token`, refreshToken: `${name}-refresh`, user: { id: name, is_demo } }) as Session;
const shown = () => ({ token: storedToken(), refreshToken: storedRefreshToken(), user: storedUser() });

describe("the sign-in of this browser", () => {
  beforeEach(() => localStorage.clear());

  it("goes to the demo data and back", () => {
    startSession(session("boss"));
    startDemo(session("boss", true));
    expect(shown()).toEqual(session("boss", true));
    expect(hasOwnSession()).toBe(true);
    endDemo();
    expect(shown()).toEqual(session("boss"));
    expect(hasOwnSession()).toBe(false);
  });

  it("leaves nothing behind for the next person", () => {
    startSession(session("boss"));
    startDemo(session("boss", true));
    startSession(session("rita", true));
    expect(hasOwnSession()).toBe(false);
    startDemo(session("boss", true));
    endSession();
    expect(localStorage.length).toBe(0);
    endDemo();
    expect(shown()).toEqual({ token: null, refreshToken: null, user: null });
  });

  it("notices when another tab went on as somebody else, or with other data", () => {
    const { user } = session("boss");
    expect(isSomeoneElse(user, user)).toBe(false);
    expect(isSomeoneElse({ ...user, is_demo: undefined }, user)).toBe(false);
    expect(isSomeoneElse(user, null)).toBe(false);
    expect(isSomeoneElse(user, { ...user, is_demo: true })).toBe(true);
    expect(isSomeoneElse(user, session("rita").user)).toBe(true);
  });

  it("survives a stored account that can't be read", () => {
    localStorage.setItem("user", "{");
    expect(storedUser()).toBeNull();
  });
});
