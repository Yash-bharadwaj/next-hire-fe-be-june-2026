import { createHash } from "node:crypto";
import { QueryTypes, type Includeable } from "sequelize";
import { acrossCompanies, inCompany } from "../config/company";
import { perDatabase } from "../config/database";
import {
  Candidate,
  CandidateSkill,
  CandidateVector,
  Company,
  Education,
  Experience,
  JobVector,
  sequelize,
  type Job,
} from "../models";
import { companyOf } from "../services/companies";
import { logger } from "../utils/logger";
import { joinFindable } from "../utils/findableCandidates";
import { atItsMaker, knownModel } from "./catalogue";
import { embedTexts, searchModelOf, TEXTS_AT_ONCE } from "./gateway";
import { AiError } from "./types";
import { aboutCandidate, aboutJob } from "./work/profiles";

/*
 * The numbers that say what candidates and jobs are about. Those of two models
 * can't be compared, so each model that some company searches with has its own.
 * Companies with the same model share them, and so nobody pays twice.
 */

type Records = { model: typeof CandidateVector | typeof JobVector; table: string };
const CANDIDATES: Records = { model: CandidateVector, table: "candidate_vectors" };
const JOBS: Records = { model: JobVector, table: "job_vectors" };

/** Whose search it is, and who pays for it. */
export interface Searcher {
  userId?: string;
  company: Company;
}

export const searcherOf = async (userId: string): Promise<Searcher> => {
  const company = await companyOf(userId);
  if (!company) throw new AiError("off");
  return { userId, company };
};

const embed = (searcher: Searcher, texts: string[], isQuestion = false) =>
  embedTexts({ ...searcher, feature: "search_data" }, texts, isQuestion);

/** For a profile that says nothing yet. It is known as such, and nobody can find it. */
const NOTHING = { text: "", vector: [] as number[] };

/** The same model gives the same numbers, whichever way the question went. */
const spaceOf = (model: string) => atItsMaker(model);
const hashOf = (text: string) => createHash("sha256").update(text).digest("hex");

const keep = async ({ model, table }: Records, record_id: string, space: string, text: string, vector: number[]) => {
  await model.upsert({ record_id, model: space, embedding: vector, text_hash: hashOf(text), checked_at: new Date() });
  if (sequelize.getDialect() !== "postgres") return;
  await sequelize
    .query(`UPDATE ${table} SET fast = :vector::vector WHERE record_id = :record_id AND model = :space`, {
      replacements: { vector: vector.length ? JSON.stringify(vector) : null, record_id, space },
    })
    .catch((error) => logger.error(`Search data of ${record_id} can't be searched fast`, error));
};

/** What a candidate is searched by. The same wherever it is read, or a change couldn't be noticed. */
const searchText = (candidate: Candidate) => aboutCandidate(candidate, { withPlace: true });

/** A function, because Sequelize changes the include objects it is given. */
const profileParts = (): Includeable[] => [
  { model: Experience, as: "experiences", separate: true, order: [["start_date", "DESC"]], limit: 5 },
  { model: Education, as: "education", separate: true, order: [["start_date", "DESC"]], limit: 3 },
  { model: CandidateSkill, as: "candidateSkills", separate: true, order: [["skill_name", "ASC"]] },
];

/** Makes the search data of these candidates, where it is missing or their profile has changed. */
const prepareCandidates = async (searcher: Searcher, space: string, ids: string[]): Promise<void> => {
  const candidates = await Candidate.findAll({ where: { id: ids }, include: profileParts() });
  const known = await CandidateVector.findAll({ where: { record_id: ids, model: space } });
  const hashes = new Map(known.map(({ record_id, text_hash }) => [record_id, text_hash]));
  const texts = candidates.map((candidate) => ({ id: candidate.id, text: searchText(candidate) }));

  const isSame = ({ id, text }: { id: string; text: string }) => hashes.get(id) === hashOf(text);
  const unchanged = texts.filter(isSame).map(({ id }) => id);
  await CandidateVector.update({ checked_at: new Date() }, { where: { record_id: unchanged, model: space } });

  const due = texts.filter((one) => !isSame(one));
  for (const { id } of due.filter(({ text }) => !text)) await keep(CANDIDATES, id, space, NOTHING.text, NOTHING.vector);
  const changed = due.filter(({ text }) => text);
  for (let from = 0; from < changed.length; from += TEXTS_AT_ONCE) {
    const part = changed.slice(from, from + TEXTS_AT_ONCE);
    const { model, vectors } = await embed(
      searcher,
      part.map(({ text }) => text),
    );
    for (const [index, { id, text }] of part.entries())
      await keep(CANDIDATES, id, spaceOf(model), text, vectors[index]);
  }
};

/** Makes the search data of someone who was just added, so that a search finds them right away. */
export const prepareNewCandidate = async (userId: string, id: string) => {
  const searcher = await searcherOf(userId);
  const model = await searchModelOf(searcher.company);
  if (model) await prepareCandidates(searcher, spaceOf(model), [id]);
};

/** Changed since the last look: the profile itself, or one of its parts. */
const IS_NEWER = [
  "c.updated_at > v.checked_at",
  ...["experiences", "education", "candidate_skills"].map(
    (table) => `EXISTS (SELECT 1 FROM ${table} p WHERE p.candidate_id = c.id AND p.updated_at > v.checked_at)`,
  ),
].join(" OR ");

const findUnprepared = async (space: string, limit: number): Promise<string[]> => {
  const rows = await sequelize.query<{ id: string }>(
    `SELECT c.id FROM candidates c ${joinFindable()}
     LEFT JOIN candidate_vectors v ON v.record_id = c.id AND v.model = :space
     WHERE v.record_id IS NULL OR ${IS_NEWER}
     LIMIT :limit`,
    { replacements: { space, limit }, type: QueryTypes.SELECT },
  );
  return rows.map(({ id }) => id);
};

/** How many candidates there are, how many a search with this model can find, and whose profile says nothing. */
export const progressOf = async (model: string): Promise<{ total: number; ready: number; empty: number }> => {
  const [row] = await sequelize.query<Record<"total" | "known" | "empty", string | number | null>>(
    `SELECT COUNT(*) AS total, COUNT(v.record_id) AS known,
       SUM(CASE WHEN v.text_hash = :nothing THEN 1 ELSE 0 END) AS empty
     FROM candidates c ${joinFindable()}
     LEFT JOIN candidate_vectors v ON v.record_id = c.id AND v.model = :space`,
    { replacements: { space: spaceOf(model), nothing: hashOf(NOTHING.text) }, type: QueryTypes.SELECT },
  );
  const empty = Number(row.empty);
  return { total: Number(row.total), ready: Number(row.known) - empty, empty };
};

/** How many are prepared in one go, so that nothing else has to wait for long. */
const AT_ONCE = 200;
/** After a refusal, such as a limit that is reached, a company is left alone for this long. */
const REST = 10 * 60_000;
const resting = new Map<string, number>();

/** For a company that has just changed something, which can have solved the problem. */
export const stopResting = (companyId: string) => resting.delete(companyId);

const round = perDatabase((): { preparing?: Promise<void> } => ({}));

/**
 * Prepares what is missing for every company that searches with AI. It pays for
 * that itself. Whoever comes while it is under way waits for the same round.
 */
export const prepareDue = (): Promise<void> => {
  const current = round();
  current.preparing ??= acrossCompanies(prepareAll).finally(() => (current.preparing = undefined));
  return current.preparing;
};

const prepareAll = async () => {
  const companies = await Company.findAll({
    order: [
      ["is_host", "DESC"],
      ["created_at", "ASC"],
    ],
  });
  for (const company of companies) {
    if ((resting.get(company.id) ?? 0) > Date.now()) continue;
    try {
      const model = await searchModelOf(company);
      if (!model) continue;
      // Each pays for its own candidates. Whoever is known to two with the same model is only prepared once.
      await inCompany(company, async () => {
        const ids = await findUnprepared(spaceOf(model), AT_ONCE);
        if (ids.length > 0) await prepareCandidates({ company }, spaceOf(model), ids);
      });
    } catch (error) {
      if (!(error instanceof AiError)) throw error;
      resting.set(company.id, Date.now() + REST);
    }
  }
};

export interface Matches {
  /** With how alike they are, from 0 to 1, the most alike first. Without it for those found by their words. */
  matches: { id: string; likeness?: number }[];
  /** Candidates that can't be found, because their profile says nothing or isn't prepared yet. */
  skippedCount: number;
}

/**
 * Unrelated texts are already half alike for some models. This spreads what a
 * model really gives over the whole range, so that nothing in common reads as 0.
 */
const spread = (space: string, alike: number): number => {
  const { floor, ceiling } = knownModel(space)?.scale ?? { floor: 0.2, ceiling: 0.8 };
  return (Math.min(Math.max(alike, floor), ceiling) - floor) / (ceiling - floor);
};

const alikeness = (one: number[], other: number[]): number => {
  let dot = 0;
  let sizes = [0, 0];
  for (let index = 0; index < one.length; index++) {
    dot += one[index] * other[index];
    sizes = [sizes[0] + one[index] ** 2, sizes[1] + other[index] ** 2];
  }
  const size = Math.sqrt(sizes[0]) * Math.sqrt(sizes[1]);
  return size ? dot / size : 0;
};

const searchFast = (space: string, vector: number[], limit: number) =>
  sequelize.query<{ id: string; alike: string | number }>(
    `SELECT c.id, 1 - (v.fast <=> :vector::vector) AS alike
     FROM candidate_vectors v JOIN candidates c ON c.id = v.record_id ${joinFindable()}
     WHERE v.model = :space AND v.fast IS NOT NULL
     ORDER BY v.fast <=> :vector::vector LIMIT :limit`,
    { replacements: { vector: JSON.stringify(vector), space, limit }, type: QueryTypes.SELECT },
  );

/** Without the extension of Postgres for this, the app compares them itself. */
const searchHere = async (space: string, vector: number[], limit: number) => {
  const rows = await CandidateVector.findAll({ where: { model: space } });
  const findable = await sequelize.query<{ id: string }>(`SELECT c.id FROM candidates c ${joinFindable()}`, {
    type: QueryTypes.SELECT,
  });
  const ids = new Set(findable.map(({ id }) => id));
  return rows
    .filter(({ record_id, embedding }) => ids.has(record_id) && embedding.length === vector.length)
    .map(({ record_id, embedding }) => ({ id: record_id, alike: alikeness(vector, embedding) }))
    .sort((one, other) => other.alike - one.alike)
    .slice(0, limit);
};

const search = async (space: string, vector: number[], limit: number): Promise<Matches> => {
  const isPostgres = sequelize.getDialect() === "postgres";
  const [rows, { ready, total }] = await Promise.all([
    isPostgres
      ? searchFast(space, vector, limit).catch((error) => {
          logger.error("Fast search failed, so the app compares by itself", error);
          return searchHere(space, vector, limit);
        })
      : searchHere(space, vector, limit),
    progressOf(space),
  ]);
  return {
    matches: rows.map(({ id, alike }) => ({ id, likeness: spread(space, Number(alike)) })),
    skippedCount: total - ready,
  };
};

/** How alike each of these texts is to the first one, from 0 to 1. Nothing is kept. */
export const compareTexts = async (searcher: Searcher, first: string, others: string[]): Promise<number[]> => {
  const { model, vectors } = await embed(searcher, [first, ...others]);
  return vectors.slice(1).map((vector) => spread(spaceOf(model), alikeness(vectors[0], vector)));
};

/** The candidates whose profile is closest to what someone wrote. */
export const findByText = async (searcher: Searcher, text: string, limit: number): Promise<Matches> => {
  const { model, vectors } = await embed(searcher, [text], true);
  return search(spaceOf(model), vectors[0], limit);
};

/** The candidates whose profile is closest to a job. What the job is about is kept for the next time. */
export const findForJob = async (searcher: Searcher, job: Job, limit: number): Promise<Matches> => {
  const text = aboutJob(job);
  const chosen = await searchModelOf(searcher.company);
  const known = chosen && (await JobVector.findOne({ where: { record_id: job.id, model: spaceOf(chosen) } }));
  if (known && known.text_hash === hashOf(text)) return search(known.model, known.embedding, limit);
  const { model, vectors } = await embed(searcher, [text], true);
  await keep(JOBS, job.id, spaceOf(model), text, vectors[0]);
  return search(spaceOf(model), vectors[0], limit);
};
