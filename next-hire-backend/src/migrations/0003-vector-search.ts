import { ensurePgVectorSupport } from "../utils/schemaPatcher";
import type { Migration } from ".";

/** Postgres only. Without it, AI matching compares vectors in the app. */
export const vectorSearch: Migration = {
  id: "0003-vector-search",
  optional: true,
  up: ensurePgVectorSupport,
};
