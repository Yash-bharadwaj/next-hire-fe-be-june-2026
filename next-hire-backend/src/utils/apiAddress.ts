import type { Request } from "express";

/** Where other systems reach a part of the API: at the address at which this request came in. */
export const apiAddress = (req: Request, part: string) => {
  const api = req.baseUrl.slice(0, req.baseUrl.lastIndexOf("/"));
  return `${req.protocol}://${req.get("host")}${api}/${part}`;
};
