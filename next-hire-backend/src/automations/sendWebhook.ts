import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import http from "node:http";
import https from "node:https";
import { BlockList, isIP, isIPv4, type LookupFunction } from "node:net";
import type { ProblemCode, StepAttempt } from "./types";

const TIMEOUT_MS = 15_000;
/** Enough to see what the receiver complains about. */
const MAX_ANSWER = 4_000;
/** Enough for the details that later actions use. */
const MAX_FULL_ANSWER = 200_000;
/** For an answer that is a list of records. */
export const MAX_RECORDS_ANSWER = 5_000_000;

/** Addresses that lead back into our own network, to the machine itself or to nobody in particular. */
const PRIVATE = new BlockList();
(
  [
    ["0.0.0.0", 8],
    ["10.0.0.0", 8],
    ["100.64.0.0", 10],
    ["127.0.0.0", 8],
    ["169.254.0.0", 16],
    ["172.16.0.0", 12],
    ["192.0.0.0", 24],
    ["192.0.2.0", 24],
    ["192.88.99.0", 24],
    ["192.168.0.0", 16],
    ["198.18.0.0", 15],
    ["198.51.100.0", 24],
    ["203.0.113.0", 24],
    ["224.0.0.0", 4],
    ["240.0.0.0", 4],
  ] as const
).forEach(([address, prefix]) => PRIVATE.addSubnet(address, prefix, "ipv4"));
// Only 2000::/3 is public IPv6. Within it, these can carry a private IPv4 address or are for documents.
const PUBLIC_IPV6 = new BlockList();
PUBLIC_IPV6.addSubnet("2000::", 3, "ipv6");
PRIVATE.addSubnet("2001::", 32, "ipv6");
PRIVATE.addSubnet("2001:db8::", 32, "ipv6");
PRIVATE.addSubnet("2002::", 16, "ipv6");

export const isPublicAddress = (address: string): boolean =>
  isIPv4(address)
    ? !PRIVATE.check(address, "ipv4")
    : PUBLIC_IPV6.check(address, "ipv6") && !PRIVATE.check(address, "ipv6");

/** For tests and for trying things out on one's own computer. Never on the live server. */
const allowsPrivate = () =>
  process.env.AUTOMATION_ALLOW_PRIVATE_ADDRESSES === "true" && process.env.NODE_ENV !== "production";

class UnsafeAddressError extends Error {
  code = "UNSAFE_ADDRESS";
}

/** Why this can't be the address of a webhook, or undefined when it can. */
export const urlProblem = (value: unknown): string | undefined => {
  let url: URL;
  try {
    url = new URL(String(value));
  } catch {
    return "Enter a full web address, such as https://example.com/webhook";
  }
  if (allowsPrivate() && url.protocol === "http:") return undefined;
  if (url.protocol !== "https:") return "The address has to start with https://";
  if (url.username || url.password) return "Put the key in the header field, not in the address";
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host) && !isPublicAddress(host) && !allowsPrivate()) return "This address is not on the public internet";
  return undefined;
};

/**
 * Looks the name up and refuses private addresses. The connection is made to
 * the very address checked here, so a name can't point elsewhere a moment later.
 */
const publicLookup: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, { ...options, all: true }, (error, found) => {
    const addresses = found as LookupAddress[];
    if (error) return callback(error, "", 0);
    if (!allowsPrivate() && !addresses.every(({ address }) => isPublicAddress(address))) {
      return callback(new UnsafeAddressError("The name points to a private address"), "", 0);
    }
    if (options.all) return callback(null, addresses);
    callback(null, addresses[0].address, addresses[0].family);
  });
};

const problemOfStatus = (status: number): ProblemCode | undefined => {
  if (status >= 200 && status < 300) return undefined;
  if (status >= 300 && status < 400) return "moved";
  if (status === 401 || status === 403) return "refused_key";
  if (status === 404) return "not_found";
  if (status === 408) return "timeout";
  if (status === 410) return "gone";
  if (status === 425 || status === 429) return "too_many";
  return status >= 500 ? "server_error" : "rejected";
};

const problemOfError = ({ code = "", name }: NodeJS.ErrnoException): ProblemCode => {
  if (code === "UNSAFE_ADDRESS") return "unsafe_address";
  if (code === "ENOTFOUND") return "unknown_address";
  if (name === "TimeoutError" || name === "AbortError" || code === "ETIMEDOUT" || code === "ABORT_ERR")
    return "timeout";
  if (/CERT|SELF_SIGNED|ISSUER|SIGNATURE|ERR_TLS/.test(code)) return "bad_certificate";
  return "unreachable";
};

/** "120" or a date, as milliseconds from now. */
const readRetryAfter = (value?: string): number | undefined => {
  if (!value) return undefined;
  const wait = /^\d+$/.test(value.trim()) ? Number(value) * 1000 : Date.parse(value) - Date.now();
  return Number.isFinite(wait) && wait > 0 ? wait : undefined;
};

/** What happened to one attempt, and how long the receiver asked us to wait. */
export interface SendResult {
  attempt: StepAttempt;
  retryAfter?: number;
  /** The answer, longer than what is kept with the attempt. */
  fullAnswer?: string;
}

export interface Outgoing {
  method: string;
  headers: Record<string, string>;
  body?: string;
}

/** Makes one request. Never throws: whatever goes wrong is in the result. */
export const sendRequest = async (
  address: string,
  { method, headers, body }: Outgoing,
  { needsAnswer = false, longest = MAX_FULL_ANSWER }: { needsAnswer?: boolean; longest?: number } = {},
): Promise<SendResult> => {
  const most = needsAnswer ? longest : MAX_ANSWER;
  const at = new Date();
  const finish = (rest: Partial<StepAttempt>, retryAfter?: number): SendResult => ({
    attempt: { at: at.toISOString(), ms: Date.now() - at.getTime(), ...rest },
    retryAfter,
  });
  const wrong = urlProblem(address);
  if (wrong) return finish({ problem: { code: "unsafe_address", detail: wrong } });

  const url = new URL(address);
  const { request } = url.protocol === "http:" ? http : https;
  try {
    return await new Promise<SendResult>((resolve, reject) => {
      const sending = request(
        url,
        {
          method,
          lookup: publicLookup,
          // The whole exchange, so a receiver can't hold on by answering a byte at a time.
          signal: AbortSignal.timeout(TIMEOUT_MS),
          headers: {
            ...headers,
            ...(body !== undefined && { "content-length": Buffer.byteLength(body) }),
            "user-agent": "NextHire-Webhooks/1.0",
          },
        },
        (reply) => {
          const status = reply.statusCode ?? 0;
          let answer = "";
          const done = () => {
            const code = problemOfStatus(status);
            resolve({
              ...finish(
                {
                  status,
                  // Postgres can't store a zero character.
                  answer: answer.slice(0, MAX_ANSWER).split("\u0000").join(""),
                  problem: code && { code, detail: `HTTP ${status} ${reply.statusMessage ?? ""}`.trim() },
                },
                readRetryAfter(reply.headers["retry-after"]),
              ),
              ...(needsAnswer && { fullAnswer: answer }),
            });
          };
          reply.setEncoding("utf8");
          reply.on("data", (part: string) => {
            answer += part;
            if (answer.length < most) return;
            done();
            reply.destroy();
          });
          reply.on("end", done);
          reply.on("error", reject);
        },
      );
      sending.on("error", reject);
      sending.end(body);
    });
  } catch (error) {
    const { message } = error as Error;
    return finish({ problem: { code: problemOfError(error as NodeJS.ErrnoException), detail: message } });
  }
};

/** Sends one message in JSON. */
export const sendWebhook = (
  address: string,
  body: string,
  headers: Record<string, string>,
  options?: { needsAnswer?: boolean },
): Promise<SendResult> =>
  sendRequest(address, { method: "POST", headers: { ...headers, "content-type": "application/json" }, body }, options);
