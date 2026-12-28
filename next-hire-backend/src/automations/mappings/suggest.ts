import { MODULES, modulesOf, type ModuleKey } from "../catalogue";
import type { MappedField, Theirs, TheirField } from "../types";
import { isFormatted, numbersIn } from "./changes";
import type { Target, TargetField } from "./targets";

/** What others call our fields. The first ones are the likeliest. */
const ALIASES: Partial<Record<ModuleKey, Record<string, string[]>>> = {
  job: {
    title: [
      "job title",
      "position title",
      "position name",
      "position",
      "role",
      "designation",
      "vacancy",
      "vacancy name",
      "headline",
      "job name",
      "name",
    ],
    description: [
      "job description",
      "summary",
      "details",
      "about",
      "about the job",
      "responsibilities",
      "body",
      "content",
      "text",
      "job text",
    ],
    external_description: ["public description", "advert", "advertisement", "job advert"],
    company_name: [
      "company",
      "hiring organization",
      "organization",
      "organisation",
      "employer",
      "client",
      "client name",
      "company display name",
    ],
    location: ["job location", "work location", "formatted location", "place", "place of work", "office", "address"],
    city: ["address locality", "town"],
    state: ["address region", "region", "province"],
    country: ["address country", "country code", "country name"],
    job_type: ["employment type", "contract type", "type of employment", "employment status", "work type", "type"],
    status: ["job status", "state of job", "posting status"],
    priority: ["urgency"],
    remote_work_allowed: [
      "remote",
      "is remote",
      "remote allowed",
      "work remote allowed",
      "work from home",
      "workplace type",
    ],
    required_skills: [
      "skills",
      "required skills",
      "must have skills",
      "must have skill",
      "must have",
      "key skills",
      "skill set",
      "mandatory skills",
      "requirements",
      "skill",
      "tags",
    ],
    preferred_skills: [
      "preferred skills",
      "additional skills",
      "nice to have",
      "nice to have skills",
      "nice to have skill",
      "optional skills",
      "good to have",
    ],
    experience_min: ["min experience", "experience from", "minimum experience", "years of experience", "experience"],
    experience_max: ["max experience", "experience to", "maximum experience"],
    education_requirements: ["education", "qualification", "qualifications", "degree", "education level"],
    salary_min: [
      "min salary",
      "salary from",
      "minimum salary",
      "pay min",
      "compensation min",
      "min value",
      "ctc min",
      "min cents",
      "pay from",
      "compensation from",
      "min pay",
    ],
    salary_max: [
      "max salary",
      "salary to",
      "maximum salary",
      "pay max",
      "compensation max",
      "max value",
      "ctc max",
      "max cents",
      "pay to",
      "compensation to",
      "max pay",
    ],
    salary_currency: ["currency", "pay currency", "currency code"],
    client_job_id: [
      "client job id",
      "requisition id",
      "requisition number",
      "job requisition id",
      "req id",
      "req number",
    ],
    salary_period: ["unit text", "pay period", "pay frequency", "salary unit", "pay unit", "rate type", "salary type"],
    positions_available: [
      "openings",
      "number of openings",
      "vacancies",
      "headcount",
      "open positions",
      "positions",
      "total job openings",
    ],
    work_schedule: ["shift", "schedule", "work hours", "shift type"],
    start_date: ["starts on", "joining date", "date of joining", "job start date"],
    end_date: ["ends on", "job end date", "contract end date"],
    application_deadline: [
      "deadline",
      "valid through",
      "closing date",
      "closing",
      "closes",
      "closes on",
      "closes at",
      "apply by",
      "expiry date",
      "expires at",
      "last date",
    ],
  },
  candidate: {
    first_name: ["given name", "forename", "localized first name"],
    last_name: ["family name", "surname", "localized last name"],
    email: ["email address", "mail", "e mail", "primary email", "contact email"],
    phone: ["phone number", "mobile", "mobile number", "telephone", "contact number", "cell"],
    location: ["city", "current location", "address", "place", "geo location name"],
    skills: ["skill set", "key skills", "expertise", "skills name"],
    experience_years: ["years of experience", "total experience", "experience", "work experience"],
    availability_status: ["availability", "status"],
    current_salary: ["current ctc", "present salary"],
    expected_salary: ["expected ctc", "salary expectation", "desired salary"],
    salary_currency: ["currency", "currency code"],
    linkedin_url: ["linkedin", "linkedin profile", "public profile url", "profile url"],
    bio: ["summary", "about", "headline", "profile summary", "introduction"],
  },
};

const RANGES: Record<string, string[]> = {
  salary: ["salary", "salary range", "pay", "pay range", "compensation", "ctc", "budget", "package"],
  experience: ["experience", "experience range", "years of experience", "experience required"],
};

/** One amount, which is then the smallest and the largest. */
const ONE_SALARY = ["value value", "salary", "base salary", "annual salary", "pay", "compensation", "ctc", "amount"];

const FULL_NAMES = ["full name", "candidate name", "applicant name", "display name", "name"];

/** Names that say nothing without what they are inside of: a "name" can be anyone's. */
const VAGUE = new Set([
  "name",
  "type",
  "status",
  "title",
  "summary",
  "description",
  "value",
  "content",
  "body",
  "text",
  "details",
  "experience",
  "date",
  "address",
]);
/** What a record is often wrapped in, or how it calls itself. */
const ITSELF = new Set([
  "job",
  "position",
  "vacancy",
  "requisition",
  "role",
  "posting",
  "jobposting",
  "candidate",
  "person",
  "profile",
  "applicant",
  "employee",
  "data",
  "attributes",
  "fields",
  "info",
  "details",
  "record",
]);

/** "jobTitle", "job_title" and "Job Title" are the same words. */
const plain = (name: string) =>
  name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\p{Letter}\p{Number}]/gu, "");

interface Named {
  path: string;
  last: string;
  /** With what it is inside of: "positionname". */
  inside: string;
  parent: string;
}

const naming = (path: string): Named => {
  const [last, parent = ""] = path.replace(/\[\]/g, "").split(".").reverse().map(plain);
  return { path, last, inside: parent + last, parent };
};

/** How well one of their names stands for one of ours. 0: it doesn't. */
const score = ({ last, inside, parent }: Named, names: string[]): number => {
  const whole = names.indexOf(inside);
  if (parent && whole >= 0) return 300 - whole;
  const own = names.indexOf(last);
  if (own < 0) return 0;
  const isVague = VAGUE.has(last) && !!parent && !ITSELF.has(parent);
  return isVague ? 0 : (parent && !ITSELF.has(parent) ? 100 : 200) - own;
};

const best = (names: string[], theirs: TheirField[], isFit: (field: TheirField) => boolean = () => true) =>
  theirs
    .filter(isFit)
    .map((field) => ({ field, points: score(naming(field.path), names) }))
    .filter(({ points }) => points > 0)
    .sort((one, other) => other.points - one.points)[0]?.field;

const namesOf = ({ module }: { module: ModuleKey }, { name, label }: Pick<TargetField, "name" | "label">) => [
  // What they call "company" can also be the "name" inside their company.
  ...new Set([name, label, ...(ALIASES[module]?.[name] ?? [])].map(plain).flatMap((one) => [one, `${one}name`])),
];

const place = (path: string) => `{{${path}}}`;

const hasTwoNumbers = ({ example }: TheirField) => typeof example === "string" && numbersIn(example).length > 1;
const hasFormatting = ({ example }: TheirField) => typeof example === "string" && isFormatted(example);

/** Whether a "state" is part of an address. On its own it is mostly how far something is. */
const isInAddress = ({ path }: TheirField, theirs: TheirField[]) => {
  const around = path.slice(0, path.lastIndexOf(".") + 1);
  const parts = [ALIASES.job!.city, ALIASES.job!.country, ["city", "country"]].flat().map(plain);
  return theirs.some(({ path: other }) => {
    const [beside, name] = [other.slice(0, other.lastIndexOf(".") + 1), naming(other).last];
    return beside === around && parts.includes(name);
  });
};

/** Links their fields to ours by name. The person has the last word. */
export const suggestImport = (target: Target, { fields: theirs }: Theirs): MappedField[] => {
  const found = new Map<string, MappedField>();
  for (const field of target.fields) {
    const match = best(namesOf(target, field), theirs, (one) => field.name !== "state" || isInAddress(one, theirs));
    if (!match) continue;
    found.set(field.name, {
      name: field.name,
      text: place(match.path),
      ...(field.type === "text" && hasFormatting(match) && { change: "plain" as const }),
      ...(field.type === "number" && /cents$/i.test(match.path) && { change: "cents" as const }),
    });
  }
  // "90000 - 130000" in one field is our smallest and largest.
  for (const [ours, names] of Object.entries(RANGES)) {
    const range = best(names.map(plain), theirs, hasTwoNumbers);
    if (!range || !target.fields.some(({ name }) => name === `${ours}_min`)) continue;
    found.set(`${ours}_min`, { name: `${ours}_min`, text: place(range.path), change: "first_number" });
    found.set(`${ours}_max`, { name: `${ours}_max`, text: place(range.path), change: "last_number" });
  }
  if (target.module === "job" && !found.has("salary_min") && !found.has("salary_max")) {
    const amount = best(
      ONE_SALARY.map(plain),
      theirs,
      ({ type, example }) => type === "number" || (typeof example === "string" && numbersIn(example).length === 1),
    );
    if (amount) {
      for (const name of ["salary_min", "salary_max"]) found.set(name, { name, text: place(amount.path) });
    }
  }
  // A person's name in one piece.
  if (target.module === "candidate" && !found.has("first_name") && !found.has("last_name")) {
    const whole = best(FULL_NAMES.map(plain), theirs);
    if (whole) {
      found.set("first_name", { name: "first_name", text: place(whole.path), change: "first_word" });
      found.set("last_name", { name: "last_name", text: place(whole.path), change: "other_words" });
    }
  }
  // No place in one piece, but in parts.
  if (target.fields.some(({ name }) => name === "location") && !found.has("location")) {
    const parts = ["city", "state", "country"].flatMap((name) => {
      const part = found.get(name) ?? { text: best([name, ...(ALIASES.job![name] ?? [])].map(plain), theirs)?.path };
      return part.text ? [part.text.startsWith("{{") ? part.text : place(part.text)] : [];
    });
    if (parts.length) found.set("location", { name: "location", text: parts.join(", ") });
  }
  return target.fields.flatMap(({ name }) => found.get(name) ?? []);
};

const KEYS = [
  "id",
  "jobid",
  "externalid",
  "reqid",
  "requisitionid",
  "jobreference",
  "reference",
  "referenceid",
  "refid",
  "ref",
  "jobcode",
  "jobnumber",
  "positionid",
  "candidateid",
  "personid",
  "number",
  "code",
  "uuid",
  "guid",
  "identifier",
  "identifiervalue",
];

/** The field that most likely tells their records apart. */
export const suggestKey = ({ fields }: Theirs): string | undefined =>
  best(
    KEYS,
    fields.filter(({ path, type }) => {
      const { parent, inside } = naming(path);
      const isTheirOwn = !parent || ITSELF.has(parent) || KEYS.includes(inside);
      return (type === "text" || type === "number") && !path.includes("[]") && isTheirOwn;
    }),
  )?.path;

/** The receiver's names, each with the detail of ours that most likely goes there. */
export const suggestMapping = (module: ModuleKey, { fields: theirs }: Theirs): MappedField[] => {
  const ours = modulesOf(module).flatMap((part) =>
    MODULES[part].fields.map((field) => ({
      path: `${part}.${field.name}`,
      isOwn: part === module,
      whole: [plain(part + field.name), plain(MODULES[part].label + field.label)],
      names: namesOf({ module: part }, field).filter((name, index) => index < 4 || !VAGUE.has(name)),
    })),
  );
  return theirs.map(({ path }) => {
    const { last, inside } = naming(path);
    const match = ours
      .map((one) => ({
        ...one,
        points: one.whole.includes(inside) || one.whole.includes(last) ? 3 : one.names.includes(last) ? 2 : 0,
      }))
      .filter(({ points }) => points > 0)
      // Its own details first, because "email" of a placement can't be that of the job.
      .sort((one, other) => other.points - one.points || Number(other.isOwn) - Number(one.isOwn))[0];
    return { name: path, text: match ? place(match.path) : "" };
  });
};
