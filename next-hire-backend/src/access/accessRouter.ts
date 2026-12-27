import { RequestHandler, Router } from "express";
import { inTheirName, requireAccess } from "../middleware/auth";
import type { RuleName } from "./rules";

type AddRoute = (path: string, rule: RuleName, ...handlers: (RequestHandler | RequestHandler[])[]) => void;

/** Every route with its rule, for the test that calls them all as every kind of person. */
interface DefinedRoute {
  method: string;
  path: string;
  rule: RuleName;
}

/**
 * The only way to define an API route. The rule comes right after the path and
 * is checked before anything else, including uploads and validation:
 *
 *   router.get("/:id", "interview.view", idValidation, validate, getInterviewById);
 */
export const accessRouter = () => {
  const routes = Router();
  const defined: DefinedRoute[] = [];
  const add =
    (method: "get" | "post" | "put" | "patch" | "delete"): AddRoute =>
    (path, rule, ...handlers) => {
      defined.push({ method: method.toUpperCase(), path, rule });
      routes[method](path, requireAccess(rule), ...handlers.flat().map(inTheirName));
    };
  return {
    routes,
    defined,
    get: add("get"),
    post: add("post"),
    put: add("put"),
    patch: add("patch"),
    delete: add("delete"),
  };
};

export type AccessRouter = ReturnType<typeof accessRouter>;
