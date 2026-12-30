import { readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PARTS } from "@/config/docs";
import { casesId, pictureId, searchDocs } from "@/lib/docsSearch";

const steps = PARTS.flatMap((part) => part.steps);
const images = steps.flatMap(({ pictures = [] }) => pictures.map(({ image }) => image));

describe("the docs", () => {
  it("shows every picture there is, each once", () => {
    const files = readdirSync(join(process.cwd(), "src/assets/docs")).map((file) => file.replace(/\.webp$/, ""));
    expect([...images].sort()).toEqual(files.sort());
  });

  it("has an address of its own for every place", () => {
    const ids = [...steps.map(({ id }) => id), ...steps.map(casesId), ...images.map(pictureId)];
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("the search in the docs", () => {
  const idsFor = (typed: string) => searchDocs(PARTS, typed).map(({ step }) => step.id);

  it("finds a step by its title first, whatever the capitals", () => {
    expect(idsFor("CREATE a job")[0]).toBe("job");
    expect(idsFor("report a problem")).toEqual(["report"]);
  });

  it("finds what is inside a step, and leads to its place", () => {
    const [found] = searchDocs(PARTS, "private window");
    expect(found.step.id).toBe("join");
    const slack = searchDocs(PARTS, "slack").find(({ step }) => step.id === "integrations");
    expect(slack?.lines.map(({ target }) => target)).toContain("integrations-cases");
  });

  it("needs every word, and finds nothing for none", () => {
    expect(idsFor("slack xylophone")).toEqual([]);
    expect(idsFor("   ")).toEqual([]);
  });
});
