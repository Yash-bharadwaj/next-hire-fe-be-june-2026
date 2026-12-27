import { readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { STEPS } from "@/config/testingGuide";

describe("the guide for testers", () => {
  it("shows every picture there is, each once", () => {
    const files = readdirSync(join(process.cwd(), "src/assets/testing")).map((file) => file.replace(/\.webp$/, ""));
    const shown = STEPS.flatMap(({ pictures }) => pictures.map(({ image }) => image));
    expect(shown.sort()).toEqual(files.sort());
  });

  it("has an address for every step", () => {
    expect(new Set(STEPS.map(({ id }) => id)).size).toBe(STEPS.length);
  });
});
