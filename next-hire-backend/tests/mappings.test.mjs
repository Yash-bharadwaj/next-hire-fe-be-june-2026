import assert from "node:assert/strict";
import { test } from "node:test";
import { startServer } from "./helpers.mjs";

/** Data of other systems, mapped to our jobs and candidates, and ours to theirs. */
const { call, get, newAccount, recruiter, candidate } = await startServer();
const stranger = (await newAccount("recruiter")).token;

const URL = "/automation-templates";
const post = (path, json, token = recruiter) => get(token, `${URL}${path}`, { json });
const refusal = async (path, json, token = recruiter) => {
  const { status, text } = await call(token, `${URL}${path}`, { json });
  return `${status} ${JSON.parse(text).message}`;
};
const readFile = (data, more = {}) =>
  post("/read-file", { kind: "import", module: "job", text: JSON.stringify(data), ...more });
const linksOf = ({ fields }) => Object.fromEntries(fields.map(({ name, text }) => [name, text]));
const shownBy = ({ fields }) => Object.fromEntries(fields.map(({ name, value, problem }) => [name, problem ?? value]));

const THEIR_JOB = {
  reqId: "R-1",
  position: { name: "Java Developer" },
  office: { city: "Pune", country: "India" },
  contractType: "FT",
  pay: { range: "90,000 - 1,30,000", currency: "INR" },
  about: "<p>Build &amp; run</p><ul><li>APIs</li></ul>",
  client: { name: "Acme" },
  skills: [{ name: "Java", level: 3 }, { name: "SQL" }],
  remote: "no",
  closes: "2027-01-31",
};
const FILE = { jobs: [THEIR_JOB, { ...THEIR_JOB, reqId: "R-2", position: { name: "Tester" }, bonus: 5 }] };

/** A saved mapping for FILE, as the app makes it from the suggestions. */
const saveMapping = async (more = {}, name = "Their jobs") => {
  const { theirs, fields, key } = await readFile(FILE);
  const input = {
    kind: "import",
    module: "job",
    name,
    content: { theirs, key, fields, ...more },
  };
  return (await post("", input)).template;
};

test("a file is read, and what we recognise is linked", async () => {
  const read = await readFile(FILE);
  assert.equal(read.kind, "example");
  assert.equal(read.theirs.list, "jobs");
  assert.equal(read.count, 2);
  assert.equal(read.key, "reqId");
  // Also a field that only the second record has.
  assert.ok(read.theirs.fields.some(({ path, type }) => path === "bonus" && type === "number"));
  assert.deepEqual(linksOf(read), {
    title: "{{position.name}}",
    description: "{{about}}",
    company_name: "{{client.name}}",
    client_job_id: "{{reqId}}",
    location: "{{office.city}}, {{office.country}}",
    job_type: "{{contractType}}",
    city: "{{office.city}}",
    country: "{{office.country}}",
    remote_work_allowed: "{{remote}}",
    required_skills: "{{skills[].name}}",
    salary_min: "{{pay.range}}",
    salary_max: "{{pay.range}}",
    salary_currency: "{{pay.currency}}",
    application_deadline: "{{closes}}",
  });

  // A job with lists of its own is still one job, unless someone says otherwise.
  const one = await readFile(THEIR_JOB);
  assert.deepEqual([one.theirs.list, one.count], ["", 1]);
  assert.deepEqual(one.lists, [{ path: "skills", count: 2 }]);
  assert.equal((await readFile(THEIR_JOB, { list: "skills" })).count, 2);
  assert.equal((await readFile([THEIR_JOB])).theirs.list, "[]");
});

test("escaped formatting, amounts in cents and fields that a customer added are understood", async () => {
  const read = await readFile({
    jobs: [
      {
        title: "Nurse",
        content: "&lt;p&gt;Care &amp;amp; support&lt;/p&gt;",
        pay: { min_cents: 9000000, max_cents: 12000000 },
        metadata: [
          { name: "Employment Type", value: "Contract" },
          { name: "Shift", value: "Night" },
        ],
      },
      { title: "Cook", content: "", pay: {}, metadata: [] },
    ],
  });
  const paths = read.theirs.fields.map(({ path }) => path);
  assert(!paths.includes("metadata"), "an empty list is no field of its own");
  const links = linksOf(read);
  assert.equal(links.job_type, "{{metadata[].Employment Type}}");
  const changes = Object.fromEntries(read.fields.map(({ name, change }) => [name, change]));
  assert.deepEqual([changes.description, changes.salary_min, changes.salary_max], ["plain", "cents", "cents"]);
});

test("the way job sites describe a job is recognised", async () => {
  const read = await readFile({
    "@type": "JobPosting",
    title: "Nurse",
    description: "Care for people",
    identifier: { "@type": "PropertyValue", name: "Clinic", value: "1234" },
    validThrough: "2027-01-18T00:00",
    employmentType: "FULL_TIME",
    hiringOrganization: { "@type": "Organization", name: "Clinic" },
    jobLocation: { address: { addressLocality: "Pune", addressCountry: "IN" } },
    baseSalary: { currency: "INR", value: { minValue: 40, maxValue: 50 } },
  });
  assert.equal(read.key, "identifier.value");
  const links = linksOf(read);
  assert.equal(links.company_name, "{{hiringOrganization.name}}");
  assert.equal(links.salary_max, "{{baseSalary.value.maxValue}}");
  assert.equal(links.application_deadline, "{{validThrough}}");
  assert.equal(links.location, "{{jobLocation.address.addressLocality}}, {{jobLocation.address.addressCountry}}");
});

test("a state is part of an address, or how far a job is", async () => {
  const address = await readFile({ state: "open", office: { city: "Pune", state: "Maharashtra" } });
  assert.equal(linksOf(address).state, "{{office.state}}");
  assert.equal(linksOf(address).location, "{{office.city}}, {{office.state}}");
  assert.equal(linksOf(await readFile({ title: "Cook", state: "open" })).state, undefined);
});

test("a schema works as well as an example", async () => {
  const read = await readFile({
    $schema: "https://json-schema.org/draft/2020-12/schema",
    type: "object",
    required: ["jobTitle"],
    properties: {
      jobTitle: { type: "string", examples: ["Cook"] },
      state: { anyOf: [{ type: "null" }, { enum: ["OPEN", "SHUT"] }] },
      place: { $ref: "#/$defs/place" },
      skills: { type: "array", items: { type: "object", properties: { name: { type: "string" } } } },
      closes: { type: ["string", "null"], format: "date" },
      again: { $ref: "#/properties/again" },
    },
    $defs: { place: { type: "object", properties: { city: { type: "string" } } } },
  });
  assert.equal(read.kind, "schema");
  assert.deepEqual(
    read.theirs.fields.filter(({ path }) => path !== "again"),
    [
      { path: "jobTitle", type: "text", example: "Cook", required: true },
      { path: "state", type: "text", example: "OPEN", options: ["OPEN", "SHUT"] },
      { path: "place.city", type: "text" },
      { path: "skills[].name", type: "list" },
      { path: "closes", type: "date" },
    ],
  );
  assert.equal(linksOf(read).title, "{{jobTitle}}");
});

test("what can't be read is refused with a reason", async () => {
  const read = (text, more) => refusal("/read-file", { kind: "import", module: "job", text, ...more });
  assert.match(await read("{ title: 1"), /^400 This isn't valid JSON/);
  assert.match(await read(""), /^400 Choose a file/);
  assert.match(await read("[1, 2]"), /^400 There are no records/);
  assert.match(await read("{}"), /^400 There are no fields/);
  assert.match(await read("{}", { module: "ticket" }), /^400/);
  const many = Object.fromEntries(Array.from({ length: 301 }, (_, index) => [`f${index}`, 1]));
  assert.match(await read(JSON.stringify(many)), /^400 This has 301 fields/);
});

test("the preview shows our record, and what is wrong with it", async () => {
  const { theirs, fields, records } = await readFile(FILE);
  const preview = (changed, record = records[0]) => {
    const names = changed.map(({ name }) => name);
    const all = [...fields.filter(({ name }) => !names.includes(name)), ...changed];
    return post("/preview", { kind: "import", module: "job", content: { theirs, fields: all }, record });
  };
  const good = await preview([]);
  assert.equal(good.is_complete, true);
  assert.deepEqual(shownBy(good), {
    title: "Java Developer",
    description: "Build & run\n\n- APIs",
    company_name: "Acme",
    client_job_id: "R-1",
    location: "Pune, India",
    job_type: "Full time",
    city: "Pune",
    country: "India",
    remote_work_allowed: "No",
    required_skills: "Java, SQL",
    salary_min: "90,000",
    salary_max: "130,000",
    salary_currency: "INR",
    salary_period: "Year",
    application_deadline: "2027-01-31",
  });

  const field = async (mapped, record) => shownBy(await preview([mapped], { ...records[0], ...record }))[mapped.name];
  assert.match(
    await field({ name: "job_type", text: "{{contractType}}" }, { contractType: "XK" }),
    /isn't one of the target's choices/,
  );
  // What somebody sees is what is saved: 25 an hour is 52,000 a year.
  const hourly = await preview([
    { name: "salary_min", text: "25" },
    { name: "salary_period", text: "hourly" },
  ]);
  assert.equal(shownBy(hourly).salary_min, "52,000");

  const values = [{ from: "xk", to: "contract" }];
  assert.equal(await field({ name: "job_type", text: "{{contractType}}", values }, { contractType: "XK" }), "Contract");
  assert.match(await field({ name: "salary_min", text: "{{pay.range}}" }), /several numbers/);
  assert.match(await field({ name: "start_date", text: "{{closes}}" }, { closes: "05/12/2026" }), /in two ways/);
  assert.equal(await field({ name: "start_date", text: "{{closes}}" }, { closes: "31/01/2027" }), "2027-01-31");
  assert.equal(await field({ name: "start_date", text: "{{closes}}" }, { closes: "01/31/2027" }), "2027-01-31");
  assert.match(await field({ name: "start_date", text: "{{closes}}" }, { closes: "31/02/2027" }), /isn't a date/);
  const dayFirst = { name: "start_date", text: "{{closes}}", change: "day_first" };
  assert.equal(await field(dayFirst, { closes: "05/12/2026" }), "2026-12-05");
  assert.equal(await field({ ...dayFirst, change: "month_first" }, { closes: "05/12/2026" }), "2026-05-12");
  assert.match(await field({ name: "start_date", text: "{{closes}}" }, { closes: "2026-06-31" }), /isn't a date/);
  assert.equal(await field({ name: "start_date", text: "{{closes}}" }, { closes: 1796428800 }), "2026-12-05");
  assert.equal(
    await field({ name: "company_name", text: "{{client.name}}", otherwise: "Our client" }, { "client.name": null }),
    "Our client",
  );
  assert.equal(
    await field({ name: "location", text: "{{office.city}}, {{office.country}}" }, { "office.city": null }),
    "India",
  );
  assert.match(await field({ name: "title", text: "{{position.name}}" }, { "position.name": null }), /Title is needed/);
  assert.match(await field({ name: "salary_min", text: "{{pay.range}}" }, { "pay.range": "-5" }), /must be positive/);
  assert.match(
    await field({ name: "title", text: "{{position.name}}" }, { "position.name": "x".repeat(201) }),
    /Up to 200/,
  );
  // Not something every object has.
  assert.match(await field({ name: "title", text: "{{position.name}}" }, { "position.name": undefined }), /needed/);
});

test("a file adds jobs once, and a later one changes them", async () => {
  const mapping = await saveMapping();
  const text = JSON.stringify(FILE);
  const check = (body, name = "import-check") => post(`/${mapping.id}/${name}`, { text: JSON.stringify(body) });
  const statuses = ({ rows }) => rows.map(({ status }) => status);
  const jobs = async () => (await get(recruiter, "/recruiter/jobs?search=Acme&limit=100")).jobs;

  assert.deepEqual(statuses(await check(FILE)), ["new", "new"]);
  assert.equal((await jobs()).length, 0, "checking saves nothing");

  const { rows } = await post(`/${mapping.id}/import`, { text });
  assert.deepEqual(
    rows.map(({ key, label, status }) => [key, label, status]),
    [
      ["R-1", "Java Developer", "new"],
      ["R-2", "Tester", "new"],
    ],
  );
  const { job } = await get(recruiter, `/recruiter/jobs/${rows[0].record_id}`).then((data) => ({
    job: data.job ?? data,
  }));
  assert.equal(job.status, "draft");
  assert.deepEqual(
    [job.salary_min, job.salary_max, job.salary_currency, job.company_name],
    [90000, 130000, "INR", "Acme"],
  );
  assert.deepEqual(job.required_skills, ["Java", "SQL"]);
  assert.equal(job.application_deadline.slice(0, 10), "2027-01-31");

  // The same file again changes nothing, and another changes only what is different.
  assert.deepEqual(statuses(await check(FILE, "import")), ["same", "same"]);
  const later = {
    jobs: [
      { ...THEIR_JOB, position: { name: "Senior Java Developer" }, contractType: "??" },
      { ...FILE.jobs[1], position: { name: "Lead tester" } },
      { ...THEIR_JOB, reqId: "R-2" },
      { ...THEIR_JOB, reqId: undefined },
      { ...THEIR_JOB, reqId: "R-5" },
    ],
  };
  const after = await check(later, "import");
  assert.deepEqual(statuses(after), ["problem", "changed", "problem", "problem", "new"]);
  assert.deepEqual(after.rows[1].changes, ["Title"]);
  assert.match(after.rows[2].problems[0].text, /Record 2 of this file/);
  assert.match(after.rows[3].problems[0].text, /nothing under "reqId"/);
  assert.deepEqual((await jobs()).map(({ title }) => title).sort(), [
    "Java Developer",
    "Java Developer",
    "Lead tester",
  ]);

  // Deleted here, and then sent again.
  assert.equal((await call(recruiter, `/jobs/${rows[0].record_id}`, { method: "DELETE" })).status, 200);
  assert.deepEqual(statuses(await check(FILE, "import")), ["new", "changed"]);

  for (const path of ["import-check", "import"]) {
    assert.equal((await call(stranger, `${URL}/${mapping.id}/${path}`, { json: { text } })).status, 403);
    assert.equal((await call(candidate, `${URL}/${mapping.id}/${path}`, { json: { text } })).status, 403);
  }
  const tooMany = { jobs: Array.from({ length: 501 }, () => THEIR_JOB) };
  assert.match(await refusal(`/${mapping.id}/import`, { text: JSON.stringify(tooMany) }), /^400 This file has 501/);
});

test("candidates come in with an account, and nobody is there twice", async () => {
  const people = [
    {
      firstName: "Asha",
      lastName: "Rao",
      emailAddress: "Asha.Rao@example.com",
      totalExperience: "5 years",
      skills: ["SQL"],
    },
    { firstName: "Carl", lastName: "Known", emailAddress: "asha.rao@example.com" },
    { firstName: "Ben", lastName: "Okoro", emailAddress: "not an address" },
  ];
  const { theirs, fields, key } = await readFile(people, { module: "candidate" });
  assert.equal(key, null);
  const { template } = await post("", {
    kind: "import",
    module: "candidate",
    name: "People",
    content: { theirs, fields },
  });
  const bring = (list) => post(`/${template.id}/import`, { text: JSON.stringify(list) });
  const { rows } = await bring(people);
  assert.deepEqual(
    rows.map(({ status }) => status),
    ["new", "problem", "problem"],
  );
  assert.match(rows[2].problems[0].text, /[Ee]mail/);
  const { candidates } = await get(recruiter, "/candidate-search/search?search=Asha");
  assert.equal(candidates.length, 1);
  assert.equal(candidates[0].experience_years, 5);
  assert.deepEqual(
    (await bring([{ ...people[0], firstName: "Someone else" }])).rows.map(({ status }) => status),
    ["same"],
  );
});

test("what stands for nothing is nothing, unless it is a name", async () => {
  const people = [
    { firstName: "Na", lastName: "Null", emailAddress: "na@example.com", phone: "N/A", currency: "none" },
    { firstName: "Kim", lastName: "-", emailAddress: "kim@example.com", phone: "not available", currency: "INR" },
    { firstName: "Lee", lastName: "Ho", emailAddress: "lee@example.com", phone: "call me", currency: "INR" },
  ];
  const { theirs, fields } = await readFile(people, { module: "candidate" });
  const content = { theirs, fields };
  const { template } = await post("", { kind: "import", module: "candidate", name: "Gaps", content });
  // The phone that can't be one is already known when the file is only looked at.
  for (const step of ["import-check", "import"]) {
    const { rows } = await post(`/${template.id}/${step}`, { text: JSON.stringify(people) });
    assert.deepEqual(
      rows.map(({ status }) => status),
      ["new", "new", "problem"],
      step,
    );
    assert.match(rows[2].problems[0].text, /phone/i);
  }
  const { candidates } = await get(recruiter, "/candidate-search/search?search=Null");
  assert.deepEqual(
    [candidates[0].last_name, candidates[0].phone, candidates[0].salary_currency],
    ["Null", null, "USD"],
  );
});

test("a mapping that can't work is refused with a reason", async () => {
  const { theirs, fields } = await readFile(FILE);
  const refused = (content, module = "job") =>
    refusal("", { kind: "import", module, name: "Wrong", content: { theirs, fields, ...content } });
  assert.match(await refused({ fields: [] }), /1 to 60 fields/);
  assert.match(await refused({ theirs: undefined }), /Add the source/);
  assert.match(await refused({ fields: [{ name: "created_by", text: "x" }] }), /no field "created_by"/);
  assert.match(await refused({ fields: [{ name: "title", text: "{{nope}}" }] }), /no field "nope"/);
  assert.match(await refused({ fields: [{ name: "title", text: "" }] }), /Say what goes into "Title"/);
  assert.match(await refused({ fields: [fields[0], fields[0]] }), /twice/);
  assert.match(await refused({ fields: [{ ...fields[0], change: "explode" }] }), /how to change it/);
  assert.match(await refused({ key: "nope" }), /no field "nope"/);
  assert.match(await refused({}, "ticket"), /Choose the target/);
});

test("our details go out under their names, with their words", async () => {
  const theirs = { employee: { first_name: "A", mail: "x" }, job_title: "t", kind: "FT", "odd name": 1 };
  const read = await post("/read-file", { kind: "mapping", module: "submission", text: JSON.stringify(theirs) });
  assert.equal(read.left_out, 1);
  assert.deepEqual(linksOf(read), {
    "employee.first_name": "{{candidate.first_name}}",
    "employee.mail": "{{candidate.email}}",
    job_title: "{{job.title}}",
    kind: "",
  });
  await get(recruiter, "/recruiter/jobs", {
    json: { title: "Out", description: "Text", company_name: "A", location: "Pune", job_type: "full_time" },
  });
  const { record, examples } = await post("/sample", { module: "job" });
  assert.equal(record, "Out");
  assert.deepEqual([examples["job.title"], examples["job.job_type"], examples["job.city"]], ["Out", "Full time", ""]);
  const { body, places } = await post("/preview", {
    kind: "mapping",
    module: "job",
    content: {
      fields: [
        { name: "kind", text: "{{job.job_type}}", values: [{ from: "full_time", to: "FT" }] },
        { name: "title", text: "{{job.title}}", change: "upper" },
        { name: "city", text: "{{job.city}}", otherwise: "Unknown" },
      ],
      theirs: read.theirs,
    },
  });
  assert.deepEqual(body, { kind: "FT", title: "OUT", city: "Unknown" });
  assert.deepEqual(
    places.map(({ value }) => value),
    ["FT", "OUT", "Unknown"],
  );
});

/** The "Job from a Website" example, saved, and how one job reads through it. */
const website = async () => {
  const { starters } = await get(recruiter, URL);
  const { purpose: _purpose, ...starter } = starters.find(({ name }) => name === "Job from a Website");
  return (await post("", { ...starter, name: `Website ${Date.now()}` })).template;
};
const POSTING = {
  title: "Nurse",
  description: "Care",
  identifier: { value: "W-1" },
  hiringOrganization: { name: "Clinic" },
  employmentType: "FULL_TIME",
  jobLocation: { address: { addressLocality: "Pune", addressCountry: "IN" } },
  baseSalary: { currency: "INR", value: { minValue: 25, maxValue: 40, unitText: "HOUR" } },
  validThrough: "2027-01-31T00:00",
};

test("one impossible date holds back one job, and a written day stays that day", async () => {
  const { id } = await website();
  const dates = {
    "2026-13-45": null,
    "2027-06-31": null,
    "2027-01-31T00:00": "2027-01-31",
    "2027-01-31 00:00:00": "2027-01-31",
    "2027-01-31T00:00:00+05:30": "2027-01-31",
    "2027-01-31T23:59:59-08:00": "2027-01-31",
    "Sun, 31 Jan 2027 00:00:00 +0530": "2027-01-31",
    "31 January 2027 00:30 IST": "2027-01-31",
    "31 January 2027": "2027-01-31",
  };
  const jobs = Object.keys(dates).map((validThrough, index) => ({
    ...POSTING,
    validThrough,
    identifier: { value: `D-${index}` },
  }));
  // A list of jobs, though the mapping was made from one.
  const { rows } = await post(`/${id}/import`, { text: JSON.stringify(jobs) });
  assert.match(rows[0].problems[0].text, /"2026-13-45" isn't a date/);
  for (const [index, day] of Object.values(dates).entries()) {
    assert.equal(rows[index].status, day ? "new" : "problem", jobs[index].validThrough);
    if (!day) continue;
    const { job } = await get(recruiter, `/jobs/${rows[index].record_id}`);
    assert.equal(job.application_deadline.slice(0, 10), day, jobs[index].validThrough);
  }
});

test("other forms of the same format are understood, and nothing is filled in silently", async () => {
  const { id } = await website();
  const place = (addressLocality) => ({ "@type": "Place", address: { addressLocality, addressCountry: "IN" } });
  const jobs = [
    { ...POSTING, jobLocation: [place("Pune"), place("Mumbai")], identifier: "P-1", hiringOrganization: "Clinic" },
    { ...POSTING, jobLocation: undefined, jobLocationType: "TELECOMMUTE", identifier: "P-2" },
    {
      ...POSTING,
      employmentType: ["FULL_TIME"],
      identifier: "P-3",
      baseSalary: { value: { minValue: 9, maxValue: 5 } },
    },
  ];
  const { rows } = await post(`/${id}/import`, { text: JSON.stringify(jobs) });
  assert.deepEqual(
    rows.map(({ status }) => status),
    ["new", "new", "problem"],
    JSON.stringify(rows),
  );
  assert.deepEqual([rows[0].filled_in, rows[1].filled_in], [[], ["Location: Remote"]]);
  assert.match(rows[2].problems[0].text, /maximum salary is below the minimum/);
  const { job } = await get(recruiter, `/jobs/${rows[0].record_id}`);
  assert.equal(job.location, "Pune, Mumbai, IN");
  assert.equal(job.company_name, "Clinic");
  // 25 to 40 an hour, for 2,080 hours a year.
  assert.deepEqual([job.salary_min, job.salary_max].map(Number), [52000, 83200]);
});

test("what somebody changed here stays, unless they say otherwise", async () => {
  const { id } = await saveMapping({}, "Kept");
  const file = (name, about, reqId = "R-77") => ({
    text: JSON.stringify({ jobs: [{ ...THEIR_JOB, reqId, position: { name }, about }] }),
  });
  // The same job, but from another place: it is here already, and stays as it is.
  const [there] = (await post(`/${id}/import`, file("Copy", "Copy", "R-1"))).rows;
  assert.equal(there.status, "same");
  assert.notEqual((await get(recruiter, `/jobs/${there.record_id}`)).job.title, "Copy");
  const [added] = (await post(`/${id}/import`, file("First", "One"))).rows;
  await get(recruiter, `/recruiter/jobs/${added.record_id}`, { method: "PUT", json: { title: "Mine" } });
  const current = async () => {
    const { job } = await get(recruiter, `/jobs/${added.record_id}`);
    return [job.title, job.description];
  };

  const [same] = (await post(`/${id}/import`, file("First", "One"))).rows;
  assert.deepEqual([same.status, same.changes, same.kept], ["same", [], ["Title"]]);
  const [later] = (await post(`/${id}/import`, file("Second", "Two"))).rows;
  assert.deepEqual([later.status, later.changes, later.kept], ["changed", ["Description"], ["Title"]]);
  assert.deepEqual(await current(), ["Mine", "Two"]);

  const [replaced] = (await post(`/${id}/import`, { ...file("Second", "Two"), replace_edits: true })).rows;
  assert.deepEqual([replaced.changes, replaced.kept], [["Title"], []]);
  assert.deepEqual(await current(), ["Second", "Two"]);
});

test("a full name becomes a first and a last name", async () => {
  const people = [
    { full_name: "Asha Devi Menon", email: "asha.menon@example.com" },
    { full_name: "Cher", email: "cher@example.com" },
  ];
  const { theirs, fields } = await readFile(people, { module: "candidate" });
  const { template } = await post("", {
    kind: "import",
    module: "candidate",
    name: "Names",
    content: { theirs, fields },
  });
  const { rows } = await post(`/${template.id}/import`, { text: JSON.stringify(people) });
  assert.deepEqual(
    rows.map(({ label, status }) => [label, status]),
    [
      ["Asha Devi Menon", "new"],
      ["Cher", "new"],
    ],
  );
  // One name alone is a whole name.
  const { candidates: single } = await get(recruiter, "/candidate-search/search?search=Cher");
  assert.deepEqual([single[0].first_name, single[0].last_name || ""], ["Cher", ""]);
  const { candidates } = await get(recruiter, "/candidate-search/search?search=Menon");
  assert.deepEqual([candidates[0].first_name, candidates[0].last_name], ["Asha", "Devi Menon"]);
  // Capitals in an address are no change.
  const again = [{ full_name: "Asha Devi Menon", email: "ASHA.Menon@example.com" }];
  const [row] = (await post(`/${template.id}/import-check`, { text: JSON.stringify(again) })).rows;
  assert.deepEqual([row.status, row.changes], ["same", []]);
});

test("the country and its money follow from the location, and nothing is made up", async () => {
  const jobIn = (location, more = {}) => ({
    id: location,
    title: "Baker",
    text: "Bread",
    place: location,
    pay: 900,
    ...more,
  });
  const file = [
    jobIn("Pune, India"),
    jobIn("Pune"),
    jobIn("Austin, TX"),
    jobIn("Bonn, X", { land: "DE", money: "CHF" }),
    jobIn("Mumbai, India", { pay: null }),
  ];
  const { theirs } = await readFile(file);
  const fields = {
    title: "{{title}}",
    description: "{{text}}",
    location: "{{place}}",
    salary_min: "{{pay}}",
    country: "{{land}}",
    salary_currency: "{{money}}",
  };
  const content = {
    theirs,
    key: "id",
    fields: [
      ...Object.entries(fields).map(([name, text]) => ({ name, text })),
      { name: "company_name", text: "", otherwise: "Acme" },
      { name: "job_type", text: "", otherwise: "full_time" },
    ],
  };
  const { template } = await post("", { kind: "import", module: "job", name: "Places", content });
  const { rows } = await post(`/${template.id}/import`, { text: JSON.stringify(file) });
  assert(rows[0].filled_in.includes("Country: India"), String(rows[0].filled_in));
  const jobs = await Promise.all(rows.map(({ record_id }) => get(recruiter, `/jobs/${record_id}`)));
  assert.deepEqual(
    jobs.map((job) => [(job.job ?? job).country, (job.job ?? job).salary_currency]),
    [
      ["India", "INR"],
      [null, "USD"],
      [null, "USD"],
      ["Germany", "CHF"],
      ["India", "INR"],
    ],
  );
  assert(rows[1].filled_in.some((one) => one.endsWith(": USD")));
});

test("one amount is the smallest and the largest salary", async () => {
  const { id } = await website();
  const baseSalary = { currency: "INR", value: { value: 900000, unitText: "YEAR" } };
  const { rows } = await post(`/${id}/import`, { text: JSON.stringify({ ...POSTING, baseSalary }) });
  const reply = await get(recruiter, `/jobs/${rows[0].record_id}`);
  const { salary_min, salary_max } = reply.job ?? reply;
  assert.deepEqual([Number(salary_min), Number(salary_max)], [900000, 900000]);

  const links = linksOf(await readFile({ ...POSTING, baseSalary }));
  assert.deepEqual([links.salary_min, links.salary_max], ["{{baseSalary.value.value}}", "{{baseSalary.value.value}}"]);
});
