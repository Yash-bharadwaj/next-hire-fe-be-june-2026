/** The address of the app for people, without a slash at the end. */
export const appUrl = () => process.env.FRONTEND_URL?.trim().replace(/\/$/, "") || "http://localhost:8080";

const LOCAL = ["http://localhost:3000", "http://localhost:5173", "http://localhost:8080"];

/** Where the app itself runs, as the browser's security rules write it. Only these pages may call or frame the API. */
export const appOrigins = () =>
  process.env.NODE_ENV === "production"
    ? [...new Set([appUrl(), "https://app.thenexthire.ai", "https://*.amplifyapp.com"])]
    : LOCAL;

export const isAppOrigin = (origin: string) =>
  appOrigins().includes(origin) ||
  (process.env.NODE_ENV === "production" && /^https:\/\/[\w.-]+\.amplifyapp\.com$/.test(origin));
