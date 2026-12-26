import type { Request } from "express";

/** The address of a request as a log may hold it: where its last part is a secret, without that. */
export const loggedUrl = ({ originalUrl }: Pick<Request, "originalUrl">) =>
  originalUrl.replace(/(\/(?:incoming|email-choice|calendar-feed)\/+)[^/?]+/i, "$1…");
