import { describe, expect, it } from "vitest";
import { mappingGap, pathsIn, sourceFields, targetFields, tidy, withField, withFile } from "@/lib/mappings";
import type { Catalogue } from "@/services/automationService";
import type { TemplateInput, TheirFile } from "@/services/templateService";

const catalogue = {
  modules: [
    {
      key: "job",
      label: "Job",
      comes_with: ["job"],
      fields: [{ name: "title", label: "Title", type: "text" }],
    },
  ],
  imports: [
    {
      module: "job",
      label: "Jobs",
      fields: [
        { name: "title", label: "Title", type: "text", isRequired: true },
        { name: "job_type", label: "Job type", type: "choice", options: ["full_time"], usual: "full_time" },
      ],
    },
  ],
} as Partial<Catalogue> as Catalogue;

const file: TheirFile = {
  kind: "example",
  theirs: {
    list: "",
    fields: [
      { path: "position.name", type: "text", example: "Cook" },
      { path: "kind", type: "text" },
    ],
  },
  lists: [],
  count: 1,
  records: [{ "position.name": "Cook", kind: "FT" }],
  fields: [
    { name: "title", text: "{{position.name}}" },
    { name: "job_type", text: "{{kind}}" },
  ],
  key: "kind",
};
const empty: TemplateInput = { kind: "import", name: "", module: "job", title: "", content: { fields: [] } };

describe("mappings", () => {
  it("know both sides, whichever is ours", () => {
    const incoming = withFile(empty, file);
    expect(sourceFields(catalogue, incoming).map(({ path }) => path)).toEqual(["position.name", "kind"]);
    expect(targetFields(catalogue, incoming)[1]).toMatchObject({
      options: [{ value: "full_time", label: "Full-time" }],
      usual: "Full-time",
    });
    const outgoing: TemplateInput = {
      ...empty,
      kind: "mapping",
      content: { theirs: file.theirs, fields: [{ name: "written", text: "" }] },
    };
    expect(sourceFields(catalogue, outgoing).map(({ path }) => path)).toEqual(["job.title"]);
    expect(targetFields(catalogue, outgoing).map(({ name }) => name)).toEqual(["position.name", "kind", "written"]);
  });

  it("keep what was linked by hand when another file comes", () => {
    const linked = { ...empty, content: { fields: [{ name: "title", text: "{{kind}}!" }], key: "gone" } };
    expect(withFile(linked, file).content).toMatchObject({
      key: "kind",
      fields: [
        { name: "title", text: "{{kind}}!" },
        { name: "job_type", text: "{{kind}}" },
      ],
    });
    const outdated = { ...empty, content: { fields: [{ name: "title", text: "{{old}}" }] } };
    expect(withFile(outdated, file).content.fields).toEqual(file.fields);
  });

  it("say what is still missing", () => {
    expect(mappingGap(catalogue, empty)).toContain("example");
    const incoming = withFile(empty, file);
    expect(mappingGap(catalogue, incoming)).toBeUndefined();
    const withFields = (fields: TemplateInput["content"]["fields"]) => ({
      ...incoming,
      content: { ...incoming.content, fields },
    });
    expect(mappingGap(catalogue, withFields([]))).toContain("Title");
    expect(mappingGap(catalogue, withFields([{ name: "title", text: "{{gone}}" }]))).toContain("gone");
    expect(mappingGap(catalogue, withFields([{ name: "title", text: "", otherwise: "Cook" }]))).toBeUndefined();
  });

  it("are saved without what was left open", () => {
    const values = [
      { from: "FT", to: "full_time" },
      { from: "PT", to: "" },
    ];
    let fields = withField([], "title", { text: "{{ kind }}", values });
    fields = withField(fields, "job_type", { change: "upper" });
    expect(pathsIn(fields[0].text)).toEqual(["kind"]);
    expect(tidy({ ...empty, content: { fields } }).content.fields).toEqual([
      { name: "title", text: "{{ kind }}", values: [values[0]] },
    ]);
  });
});
