import { readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { SETTINGS_GUIDE } from "@/config/settingsTestingGuide";
import { HIRE_GUIDE, type Guide } from "@/config/testingGuide";

const stepsOf = ({ parts }: Guide) => parts.flatMap(({ steps }) => steps);

describe("the guides for testers", () => {
  it("show every picture there is, each once", () => {
    const files = readdirSync(join(process.cwd(), "src/assets/testing")).map((file) => file.replace(/\.webp$/, ""));
    const shown = [HIRE_GUIDE, SETTINGS_GUIDE]
      .flatMap(stepsOf)
      .flatMap(({ pictures }) => pictures.map(({ image }) => image));
    expect(shown.sort()).toEqual(files.sort());
  });

  it("have an address for every step", () => {
    for (const guide of [HIRE_GUIDE, SETTINGS_GUIDE]) {
      const steps = stepsOf(guide);
      expect(new Set(steps.map(({ id }) => id)).size).toBe(steps.length);
    }
  });
});
