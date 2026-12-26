import type { FormField } from "@/lib/valueForm";
import type { Department, ImportRow, Member, Permission, Reach, TeamChange } from "@/services/teamService";

export const teamUrls = {
  users: "/dashboard/settings?tab=users",
  roles: "/dashboard/settings?tab=roles",
  chart: "/dashboard/org-hierarchy",
  person: (id: string) => `/dashboard/users/${id}`,
  /** The chart with this person in the middle. */
  inChart: (id: string) => `/dashboard/org-hierarchy?person=${id}`,
};

export const REACHES: Record<Reach, { label: string; description: string }> = {
  own: { label: "Own Work", description: "What they made, are assigned to or take part in" },
  team: { label: "Own and Team's Work", description: "Also the work of everyone below them in the org hierarchy" },
  all: { label: "All Work", description: "The work of everyone in the company" },
};

/**
 * What a role allows after one permission was ticked or unticked: what it needs
 * comes along, and what needs it goes along.
 */
export const togglePermission = (allowed: readonly string[], key: string, permissions: Permission[]): string[] => {
  if (allowed.includes(key)) {
    const gone = new Set([key]);
    for (let size = 0; size !== gone.size;) {
      size = gone.size;
      permissions.filter(({ needs }) => needs.some((one) => gone.has(one))).forEach((one) => gone.add(one.key));
    }
    return allowed.filter((one) => !gone.has(one));
  }
  const needs = permissions.find((one) => one.key === key)?.needs ?? [];
  return [...new Set([...allowed, key, ...needs])];
};

export const formatPeople = (count: number) => `${count} ${count === 1 ? "person" : "people"}`;

/** "L2": two people are above them. */
export const levelLabel = (level: number | null) => (level === null ? "—" : `L${level}`);

export const levelHint = (level: number) => (level === 0 ? "Reports to nobody" : `${formatPeople(level)} above`);

export const isPresent = ({ status }: Member) => status !== "deactivated";

const withTitle = ({ name, job_title }: Member) => (job_title ? `${name}, ${job_title}` : name);

/** Everyone below this person, however far down. */
export const idsBelow = (id: string, people: Member[]): Set<string> => {
  const below = new Set<string>();
  const add = (managerId: string) =>
    people.forEach((one) => {
      if (one.manager?.id !== managerId || below.has(one.id)) return;
      below.add(one.id);
      add(one.id);
    });
  add(id);
  return below;
};

/** From the top down to this person, themselves included. */
export const lineTo = (id: string, people: Member[]): Member[] => {
  const known = new Map(people.map((one) => [one.id, one]));
  const line: Member[] = [];
  for (let next = known.get(id); next && !line.includes(next); next = known.get(next.manager?.id ?? "")) {
    line.unshift(next);
  }
  return line;
};

export const NOBODY = { value: "", label: "Nobody (L0)" };
export const NO_DEPARTMENT = { value: "", label: "No department" };

/** Who these people can report to: anyone who is here, except themselves and whoever is below them. */
export const managerOptions = (people: Member[], ids: string[] = []) => {
  const left = new Set(ids.flatMap((id) => [id, ...idsBelow(id, people)]));
  return [
    NOBODY,
    ...people
      .filter((one) => isPresent(one) && !left.has(one.id))
      .map((one) => ({ value: one.id, label: withTitle(one) })),
  ];
};

/** Departments under the one they are part of: "Sales / Europe". */
/** Whether this department is the other one, or a part of it. */
export const isWithin = (id: string | undefined, otherId: string, departments: Department[]): boolean => {
  const seen = new Set<string>();
  for (let next = id; next && !seen.has(next);) {
    if (next === otherId) return true;
    seen.add(next);
    const current: string = next;
    next = departments.find((one) => one.id === current)?.parent_id ?? undefined;
  }
  return false;
};

export const departmentPath = (department: Department, departments: Department[]): string => {
  const names = [department.name];
  const seen = new Set([department.id]);
  let above = departments.find(({ id }) => id === department.parent_id);
  while (above && !seen.has(above.id)) {
    seen.add(above.id);
    names.unshift(above.name);
    const { parent_id } = above;
    above = departments.find(({ id }) => id === parent_id);
  }
  return names.join(" / ");
};

export const departmentOptions = (departments: Department[]) =>
  departments
    .map((one) => ({ value: one.id, label: departmentPath(one, departments) }))
    .sort((a, b) => a.label.localeCompare(b.label));

export const NAME_FIELDS: FormField[] = [
  { name: "first_name", label: "First Name", required: true, placeholder: "Enter first name" },
  { name: "last_name", label: "Last Name", placeholder: "Enter last name" },
];

const FIELD_LABELS: Record<string, string> = {
  first_name: "First name",
  last_name: "Last name",
  job_title: "Job title",
  phone: "Phone",
  role: "Role",
  department: "Department",
  manager: "Reports to",
};

/** One entry of someone's history in words. */
export const describeChange = ({ kind, old_value, new_value }: TeamChange): { label: string; detail: string } => {
  switch (kind) {
    case "invited":
      return { label: "Invited", detail: `Invitation for ${new_value}` };
    case "joined":
      return { label: "Joined", detail: "Accepted the invitation" };
    case "deactivated":
      return { label: "Deactivated", detail: new_value ? `Open work went to ${new_value}` : "Signed out everywhere" };
    case "activated":
      return { label: "Activated", detail: "Can sign in again" };
    default: {
      const from = old_value || (kind === "manager" ? "Nobody" : "Empty");
      const to = new_value || (kind === "manager" ? "Nobody" : "Empty");
      return { label: `${FIELD_LABELS[kind] ?? kind} changed`, detail: old_value ? `${from} → ${to}` : to };
    }
  }
};

/** What each column of a file with people may be called. The first name is the one in our own example. */
const COLUMNS: Record<keyof ImportRow, string[]> = {
  first_name: ["First Name", "Given Name", "Forename"],
  last_name: ["Last Name", "Surname", "Family Name"],
  email: ["Email", "Email Address", "Work Email", "Mail"],
  job_title: ["Job Title", "Title", "Position", "Designation"],
  phone: ["Phone", "Phone Number", "Mobile"],
  role: ["Role"],
  department: ["Department", "Team"],
  manager_email: ["Manager Email", "Reports To", "Manager", "Reports To Email", "Supervisor Email"],
};

export const IMPORT_COLUMNS = Object.entries(COLUMNS).map(([field, [header]]) => ({
  field: field as keyof ImportRow,
  header,
}));

/** The filled lines of a file that a spreadsheet saved, whichever separator it uses, numbered as the spreadsheet does. */
const readLines = (text: string): { line: number; cells: string[] }[] => {
  const source = text.replace(/^\uFEFF/, "");
  const [firstLine] = source.split(/\r?\n/, 1);
  const separator = [",", ";", "\t"].sort((a, b) => firstLine.split(b).length - firstLine.split(a).length)[0];
  const rows: string[][] = [[]];
  let cell = "";
  let isQuoted = false;
  const endCell = () => {
    rows[rows.length - 1].push(cell.trim());
    cell = "";
  };
  for (let at = 0; at < source.length; at++) {
    const letter = source[at];
    if (isQuoted) {
      if (letter !== '"') cell += letter;
      else if (source[at + 1] === '"') cell += source[++at];
      else isQuoted = false;
    } else if (letter === '"' && !cell.trim()) {
      isQuoted = true;
      cell = "";
    } else if (letter === separator) endCell();
    else if (letter === "\n") {
      endCell();
      rows.push([]);
    } else if (letter !== "\r") cell += letter;
  }
  endCell();
  return rows.map((cells, index) => ({ line: index + 1, cells })).filter(({ cells }) => cells.some(Boolean));
};

export const readCsv = (text: string): string[][] => readLines(text).map(({ cells }) => cells);

const plain = (header: string) => header.toLowerCase().replace(/[^a-z]/g, "");

/** The people in such a file with the line each is on, or what is missing in its first line. */
export const readPeople = (text: string): { rows: ImportRow[]; lines: number[]; missing: string[] } => {
  const [first, ...rest] = readLines(text);
  const headers = first?.cells ?? [];
  const positions = Object.entries(COLUMNS).map(
    ([field, names]) =>
      [field, headers.findIndex((header) => names.some((name) => plain(name) === plain(header)))] as const,
  );
  const missing = positions.flatMap(([field, at]) =>
    at < 0 && ["first_name", "email"].includes(field) ? [COLUMNS[field as keyof ImportRow][0]] : [],
  );
  const rows = rest.map(
    ({ cells }) => Object.fromEntries(positions.map(([field, at]) => [field, cells[at] ?? ""])) as unknown as ImportRow,
  );
  return { rows, lines: rest.map(({ line }) => line), missing };
};
