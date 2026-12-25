/** The address of the app for people, without a slash at the end. */
export const appUrl = () => process.env.FRONTEND_URL?.trim().replace(/\/$/, "") || "http://localhost:8080";
