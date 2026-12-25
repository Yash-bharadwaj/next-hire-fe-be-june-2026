// Prints every route of the API with the rule that guards it: npm run routes
import { API } from "../routes";

const routes = Object.entries(API).flatMap(([base, { defined }]) =>
  defined.map(({ method, path, rule }) => `${method} ${base}${path === "/" ? "" : path} ${rule}`),
);
console.log(routes.join("\n"));
