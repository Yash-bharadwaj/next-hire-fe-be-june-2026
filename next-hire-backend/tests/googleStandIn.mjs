import { createHash } from "node:crypto";
import { createServer } from "node:http";

/**
 * Stands in for Google: the sign-in, and one calendar for each account. It
 * checks what Google checks, such as the secret that belongs to a sign-in.
 */
export const startGoogle = async () => {
  const google = {
    /** What the calendar of an account shows, by the address of the account. */
    calendars: {},
    /** Which account signs in next, and with which rights. */
    email: "rita@example.com",
    leavesOut: "",
    /** Answers that come before the real ones, such as { status: 503 }. */
    failures: [],
    calls: [],
    busy: [],
    signedOut: new Set(),
  };
  const codes = new Map();
  const tokenOf = (kind, email) => `${kind}:${email}`;
  const json = (reply, status, value) =>
    reply
      .writeHead(status, { "content-type": "application/json" })
      .end(value === undefined ? "" : JSON.stringify(value));

  /** What a person does on Google's page: gives back the address that Google sends them to. */
  google.agree = (address) => {
    const { searchParams: asked } = new URL(address);
    const code = `code-${codes.size}`;
    codes.set(code, {
      email: google.email,
      challenge: asked.get("code_challenge"),
      redirect: asked.get("redirect_uri"),
      scope: asked
        .get("scope")
        .split(" ")
        .filter((one) => !google.leavesOut || !one.endsWith(google.leavesOut))
        .join(" "),
    });
    const back = new URL(asked.get("redirect_uri"));
    back.search = new URLSearchParams({ code, state: asked.get("state") });
    return back;
  };

  const giveToken = (reply, form) => {
    if (form.get("client_secret") !== "google-secret") return json(reply, 401, { error: "invalid_client" });
    if (form.get("grant_type") === "refresh_token") {
      const email = form.get("refresh_token").replace(/^refresh:/, "");
      if (google.signedOut.has(email)) return json(reply, 400, { error: "invalid_grant" });
      return json(reply, 200, { access_token: tokenOf("access", email), expires_in: 3600 });
    }
    const started = codes.get(form.get("code"));
    const proof = createHash("sha256").update(form.get("code_verifier")).digest("base64url");
    if (!started || started.challenge !== proof || started.redirect !== form.get("redirect_uri"))
      return json(reply, 400, { error: "invalid_grant" });
    codes.delete(form.get("code"));
    const { email, scope } = started;
    google.signedOut.delete(email);
    const id_token = ["", Buffer.from(JSON.stringify({ email })).toString("base64url"), ""].join(".");
    json(reply, 200, {
      access_token: tokenOf("access", email),
      refresh_token: tokenOf("refresh", email),
      expires_in: 3600,
      scope,
      id_token,
    });
  };

  const workOnEvents = (reply, method, email, id, body) => {
    const events = (google.calendars[email] ??= new Map());
    if (method === "POST") {
      const { conferenceData, ...event } = JSON.parse(body);
      if (!/^[a-v0-9]{5,1024}$/.test(event.id)) return json(reply, 400, { error: { message: "Invalid id" } });
      if (events.has(event.id)) return json(reply, 409, { error: { message: "Already exists" } });
      // The link comes a moment later, as at Google.
      if (conferenceData)
        setTimeout(() => (event.hangoutLink = `https://meet.google.com/${event.id.slice(0, 10)}`), 200);
      events.set(event.id, event);
      return json(reply, 200, event);
    }
    const event = events.get(id);
    if (!event) return json(reply, 404, { error: { message: "Not Found" } });
    if (method === "DELETE") {
      events.delete(id);
      return reply.writeHead(204).end();
    }
    if (method === "PATCH") {
      const { conferenceData, ...changes } = JSON.parse(body);
      Object.assign(event, changes);
      if (conferenceData === null) delete event.hangoutLink;
    }
    json(reply, 200, event);
  };

  const server = createServer((request, reply) => {
    let body = "";
    request.on("data", (part) => (body += part));
    request.on("end", () => {
      const { method } = request;
      const { pathname } = new URL(request.url, "http://google");
      google.calls.push(`${method} ${pathname}`);
      if (pathname === "/token") return giveToken(reply, new URLSearchParams(body));
      if (pathname === "/revoke") return json(reply, 200, {});
      if (pathname === "/o/oauth2/v2/auth")
        return reply.writeHead(302, { location: String(google.agree(`http://google${request.url}`)) }).end();
      const email = request.headers.authorization?.replace("Bearer access:", "");
      if (!email) return json(reply, 401, { error: { message: "No token" } });
      const failure = google.failures.shift();
      if (failure) return json(reply, failure.status, { error: { message: "Backend Error" } });
      if (pathname === "/calendar/v3/freeBusy")
        return json(reply, 200, { calendars: { primary: { busy: google.busy } } });
      const [, id] = pathname.match(/^\/calendar\/v3\/calendars\/primary\/events(?:\/(\w+))?$/) ?? [];
      workOnEvents(reply, method, email, id, body);
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  google.close = () => server.close();
  google.settings = {
    GOOGLE_BASE_URL: `http://127.0.0.1:${server.address().port}`,
    GOOGLE_CLIENT_ID: "google-client",
    GOOGLE_CLIENT_SECRET: "google-secret",
    AUTOMATION_ALLOW_PRIVATE_ADDRESSES: "true",
  };
  return google;
};
