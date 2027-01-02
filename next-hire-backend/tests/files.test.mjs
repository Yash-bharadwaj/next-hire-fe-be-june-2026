import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { startAiStandIn } from "./aiStandIn.mjs";
import { PASSWORD, startMailServer, startServer } from "./helpers.mjs";

/*
 * Resumes and job descriptions come in every format: Word files old and new,
 * PDFs, pictures and scans. Everything in tests/files is made up.
 */

const ai = await startAiStandIn();
const { settings } = await startMailServer();
const { call, get, newCompany, uploads, recruiter, candidate } = await startServer({
  ...settings,
  ...ai.settings,
  GEMINI_API_KEY: "AIza-key-of-the-host-0000",
  AI_RATE_LIMIT_MAX: "100000",
});

const fileOf = (name) => readFileSync(join(import.meta.dirname, "files", name));
const TYPES = {
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  pdf: "application/pdf",
  jpg: "image/jpeg",
};
const formWith = (field, content, name, type = TYPES[name.split(".").pop()] ?? "") => {
  const form = new FormData();
  form.set(field, new Blob([content], { type }), name);
  return form;
};

const RESUME = {
  name: "Ananya Krishnan",
  skills: [{ name: "Java", category: "technical" }],
  education: [],
  experience: [],
  certifications: [],
};
let seen = [];
const reads = (answer) => {
  seen = [];
  ai.says = (question) => {
    seen.push(question);
    return typeof answer === "function" ? answer(question) : answer;
  };
};
/** The same person comes back with every file, so each is another one on purpose. */
const readResume = (token, ...file) => {
  const form = formWith("resume", ...file);
  form.set("add_anyway", "true");
  return call(token, "/candidate-search/parse-resume", { form });
};

test("a Word file is read whole, old or new, whatever it is called and whoever wrote it", async () => {
  const rtf = String.raw`{\rtf1\ansi{\fonttbl{\f0 Arial;}}{\*\generator Msftedit;}\uc1 Ananya \b Krishnan\b0\par +91 98450 12345\par J\'f6rg, \u8377?32 LPA\par}`;
  const page = `<html><head><style>p{color:red}</style></head><body><p>Ananya Krishnan<br>+91 98450 12345</p><p>J&ouml;rg, J&#246;rg, &#x20B9;32 LPA</p></body></html>`;
  reads(RESUME);
  for (const [name, content, type] of [
    ["resume.doc", fileOf("resume.doc")],
    ["resume.docx", fileOf("resume.docx")],
    // A computer without Word sends the file without saying what it is.
    ["Resume Final.DOC", fileOf("resume.doc"), "application/octet-stream"],
    // Job portals call their files ".doc", and Word opens them all.
    ["portal.doc", rtf],
    ["naukri.doc", page],
    ["wrong.docx", fileOf("resume.doc")],
  ]) {
    const { status, body } = await readResume(recruiter, content, name, type);
    assert.equal(status, 201, `${name}: ${body.message}`);
    const { text, file } = seen.at(-1);
    assert.equal(file, undefined, name);
    assert.match(text, /Ananya Krishnan/, name);
    // It stands in the header, or in a line of its own.
    assert.match(text, /\+91 98450 12345/, name);
    assert.doesNotMatch(text, /Arial|Msftedit|color:red|\\par|<p>/, name);
    if (type !== undefined || name.startsWith("resume")) assert.match(text, /Java\tSpring Boot\tKafka/, name);
  }
  assert.match(seen[3].text, /Ananya Krishnan\n\+91 98450 12345\nJörg, ₹32 LPA/);
  assert.match(seen[4].text, /Ananya Krishnan\n\+91 98450 12345\s+Jörg, Jörg, ₹32 LPA/);
});

test("a picture and a scan go to the model itself, at every provider in its own way", async () => {
  for (const [provider, key] of [
    ["openai", "sk-files-of-a-company-01"],
    ["anthropic", "sk-ant-files-of-company-1"],
    ["google", "AIza-files-of-a-company-1"],
    ["openrouter", "sk-or-files-of-company-1"],
  ]) {
    const { token } = await newCompany();
    await get(token, `/ai/keys/${provider}`, { method: "PUT", json: { key, password: PASSWORD } });
    reads(RESUME);
    ai.forget();
    for (const [name, type] of [
      ["photo.jpg", "image/jpeg"],
      ["scan.pdf", "application/pdf"],
    ]) {
      const { status, body } = await readResume(token, fileOf(name), name);
      assert.equal(status, 201, `${provider}: ${body.message}`);
      assert.equal(body.data.candidate.first_name, "Ananya");
      assert.deepEqual(seen.at(-1).file, { type, data: fileOf(name).toString("base64") }, provider);
    }
    // Nobody but the chosen model reads a scan, although OpenRouter would send it elsewhere.
    const asked = ai.questions().filter(({ question }) => JSON.stringify(question).includes("Read the file."));
    assert.deepEqual([asked.length, new Set(asked.map((one) => one.key)).size, asked[0].key], [2, 1, key]);
    if (provider === "openrouter") assert.equal(asked[1].question.plugins[0].pdf.engine, "native");
  }
});

test("a job description can be a picture or an old Word file as well", async () => {
  const JOB = { title: "Java Developer", location: "Pune", required_skills: ["Java"] };
  reads(JOB);
  for (const name of ["photo.jpg", "resume.doc"]) {
    const form = formWith("job_description", fileOf(name), name);
    const { job } = await get(recruiter, "/jobs/parse", { form });
    assert.deepEqual([job.title, job.attachments.length], ["Java Developer", 1]);
  }
  assert.deepEqual([seen[0].file?.type, seen[1].file], ["image/jpeg", undefined]);
});

test("a file that can't be read says why, and nothing is left of it", async () => {
  reads(RESUME);
  const pdfOf = (pages) => {
    const kids = Array.from({ length: pages }, (_, index) => `${index + 3} 0 R`).join(" ");
    const page = (index) => `${index + 3} 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 99 99]>>endobj\n`;
    return `%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Count ${pages}/Kids[${kids}]>>endobj\n${Array.from({ length: pages }, (_, index) => page(index)).join("")}trailer<</Root 1 0 R>>`;
  };
  for (const [name, content, answer] of [
    ["locked.pdf", fileOf("locked.pdf"), /^422 .*protected with a password/],
    ["broken.doc", fileOf("resume.doc").subarray(0, 9000), /^422 .*may be damaged/],
    ["empty.txt", " \n", /^422 There is no text in this file/],
    ["film.doc", Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypmp42")]), /^422 This kind of file/],
    ["long.pdf", pdfOf(11), /^422 This scan has 11 pages\. Please upload one with up to 10/],
    ["huge.jpg", Buffer.concat([fileOf("photo.jpg"), Buffer.alloc(7.5 * 1024 * 1024)]), /^422 .*up to 7 MB/],
    ["program.exe", "MZ", /^400 Only PDF, DOC, DOCX/],
  ]) {
    const { status, body } = await readResume(recruiter, content, name);
    assert.match(`${status} ${body.message}`, answer, name);
  }
  assert.deepEqual(seen, [], "none of them costs anything");

  // Something else than a resume makes no candidate.
  reads({ name: null, skills: [], education: [], experience: [], certifications: [] });
  const { status, body } = await readResume(recruiter, fileOf("photo.jpg"), "holiday.jpg");
  assert.equal(`${status} ${body.message}`, "422 No resume was found in this file. Choose another one");
  assert.deepEqual(readdirSync(join(uploads, "documents_tmp")), []);
});

test("a candidate can upload a picture of the resume, and an old Word file shows its text", async () => {
  const upload = (...file) => call(candidate, "/candidate/resume/upload", { form: formWith("resume", ...file) });
  for (const [name, ending] of [
    ["photo.jpg", ".jpg"],
    ["resume.doc", ".doc"],
  ]) {
    const { status, body } = await upload(fileOf(name), name);
    assert.equal(status, 200, body.message);
    assert.ok(body.data.resume_url.endsWith(ending));
    const preview = await call(candidate, `/files/preview-text?key=${encodeURIComponent(body.data.resume_url)}`);
    if (ending === ".doc") assert.match(preview.body.data.text, /Lakeside Bank Technologies/);
    else assert.match(`${preview.status} ${preview.body.message}`, /^422 This is a picture or a scan/);
  }
  assert.equal((await upload("<script>", "page.html", "text/html")).status, 400);
});
