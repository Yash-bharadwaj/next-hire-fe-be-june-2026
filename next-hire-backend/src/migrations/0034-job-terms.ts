import { DataTypes, QueryTypes } from "sequelize";
import { sequelize } from "../models";
import { addColumnIfMissing, type Migration } from ".";

interface StoredJob {
  id: string;
  company_id: string | null;
  external_description: string;
}

/** The form kept these as "Label: value" lines at the end of the external description. */
const LINES: Record<string, string> = {
  client_job_id: "Client Job ID",
  tax_terms: "Tax Terms",
  payment_terms: "Payment Terms",
  expenses_paid: "Expenses Paid",
  spoken_languages: "Spoken Languages",
  documents_required: "Required Documents",
};
/** Older jobs have the contact there too, who has a field of their own by now. */
const LEFT_OVER = "Client Contact";

const LENGTHS: Record<string, number> = {
  client_job_id: 100,
  tax_terms: 100,
  payment_terms: 100,
  spoken_languages: 255,
};

const lineOf = (label: string) => new RegExp(`^[ \\t]*${label}:[ \\t]*(.*)$\\n?`, "mi");

const toStored = (column: string, value: string): string | boolean | null => {
  if (column === "expenses_paid") return value.toLowerCase() === "yes";
  if (column !== "documents_required") return value.slice(0, LENGTHS[column]).trim() || null;
  const documents = value.split(",").map((one) => one.trim());
  return JSON.stringify(documents.filter(Boolean));
};

/** Takes the lines out of a text, and gives back what each says. */
const takeLines = (stored: string) => {
  const found: Record<string, string | boolean | null> = {};
  let text = stored;
  for (const [column, label] of Object.entries(LINES)) {
    const match = lineOf(label).exec(text);
    if (!match) continue;
    found[column] = toStored(column, match[1].trim());
    text = text.replace(match[0], "");
  }
  text = text.replace(lineOf(LEFT_OVER), "");
  return { found, text: text.replace(/\n{3,}/g, "\n\n").trim() };
};

/** What a job is agreed on gets columns of its own, and the client's number for it becomes unique in a company. */
export const jobTerms: Migration = {
  id: "0034-job-terms",
  up: async () => {
    for (const [name, length] of Object.entries(LENGTHS)) {
      await addColumnIfMissing("jobs", name, { type: DataTypes.STRING(length), allowNull: true });
    }
    await addColumnIfMissing("jobs", "documents_required", { type: DataTypes.TEXT, allowNull: true });
    await addColumnIfMissing("jobs", "expenses_paid", {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    });
    await addColumnIfMissing("jobs", "salary_period", {
      type: DataTypes.STRING(10),
      allowNull: false,
      defaultValue: "year",
    });

    const labels = [...Object.values(LINES), LEFT_OVER];
    const jobs = await sequelize.query<StoredJob>(
      `SELECT id, company_id, external_description FROM jobs
       WHERE ${labels.map((_label, index) => `external_description LIKE :label${index}`).join(" OR ")}
       ORDER BY created_at, id`,
      {
        type: QueryTypes.SELECT,
        replacements: Object.fromEntries(labels.map((label, index) => [`label${index}`, `%${label}:%`])),
      },
    );
    const taken = new Set<string>();
    for (const { id, company_id, external_description } of jobs) {
      const { found, text } = takeLines(external_description);
      // Until now two jobs could have the same number. The newer one says so in its own.
      if (typeof found.client_job_id === "string") {
        const number = found.client_job_id;
        const isTaken = () => taken.has(`${company_id} ${String(found.client_job_id).toLowerCase()}`);
        for (let turn = 2; isTaken(); turn++) found.client_job_id = `${number.slice(0, 90)} (${turn})`;
        taken.add(`${company_id} ${String(found.client_job_id).toLowerCase()}`);
      }
      const values = { ...found, external_description: text || null };
      const columns = Object.keys(values).map((name) => `${name} = :${name}`);
      await sequelize.query(`UPDATE jobs SET ${columns.join(", ")} WHERE id = :id`, {
        replacements: { ...values, id },
      });
    }

    const inAnyCase = sequelize.getDialect() === "postgres" ? "LOWER(client_job_id)" : "client_job_id COLLATE NOCASE";
    await sequelize.query(`CREATE UNIQUE INDEX IF NOT EXISTS jobs_client_job_id ON jobs (company_id, ${inAnyCase})`);
  },
};
