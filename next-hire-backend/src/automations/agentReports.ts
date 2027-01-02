import { Op, type Transaction } from "sequelize";
import { AgentReport, AutomationRun, AutomationStep, AutomationTemplate } from "../models";
import { createError } from "../utils/appError";
import { contextFor, maySee } from "./access";
import { answersInWords, askAgent, mayRun, readFor, withDetails } from "./agents";
import { MODULES, type ModuleKey } from "./catalogue";
import { buildContext } from "./context";
import { canPass, explain } from "./problems";
import { readRecord } from "./sample";
import type { AgentContent } from "./types";

/*
 * What agents say on the page of a record. Everyone has their own agents there,
 * those that are turned on for this kind of record, and sees their answers. An
 * agent works when somebody presses Run, and when an event starts it, such as its
 * own (see agentTriggers.ts). One that has a place that is kept new, such as
 * "What's New" of a client, is also asked by the app itself: when the place is
 * opened, and the last answer is a day old or from before the agent was changed.
 */

const STAYS_NEW = 24 * 60 * 60 * 1000;

/** The record that an answer is about. */
export interface About {
  module: ModuleKey;
  record_id: string;
}

const agentsFor = (userId: string, module: ModuleKey) =>
  AutomationTemplate.findAll({
    where: { created_by: userId, kind: "agent", module, is_active: true },
    order: [["name", "ASC"]],
  });

const assertSees = async (userId: string, { module, record_id }: About) => {
  if (!(await maySee(userId, module, record_id))) throw createError(`${MODULES[module].label} not found`, 404);
};

const newest = (agentId: string, about: About, status?: AgentReport["status"]) =>
  AgentReport.findOne({
    where: { agent_id: agentId, ...about, ...(status && { status }) },
    order: [["created_at", "DESC"]],
  });

const isOld = (agent: AutomationTemplate, last: AgentReport | null) =>
  !last || Date.now() - last.created_at.getTime() > STAYS_NEW || last.created_at < agent.updated_at;

const MINUTE = 60_000;

/** Whether an event has started this agent for the record, and it hasn't answered yet. */
const findStarted = async (agentId: string, { module, record_id }: About) => {
  const step = await AutomationStep.findOne({
    where: {
      kind: "agent",
      status: ["waiting", "retrying"],
      next_attempt_at: { [Op.ne]: null },
      action: { agent_id: agentId },
    },
    attributes: ["next_attempt_at", "problem"],
    include: [
      {
        model: AutomationRun,
        as: "run",
        attributes: [],
        required: true,
        where: { is_test: false, context: { [module]: { id: record_id } } },
      },
    ],
    order: [["next_attempt_at", "ASC"]],
  });
  if (!step) return null;
  const at = step.next_attempt_at!;
  // Soon enough to wait for it on the page. Otherwise, when it is asked again and why not now.
  return at.getTime() < Date.now() + 2 * MINUTE ? { at: null, why: null } : { at, why: explain(step.problem)?.title };
};

/** The last answer of an agent, and what went wrong if it was asked once more since. */
const describe = async (agent: AutomationTemplate, about: About) => {
  const [last, started] = await Promise.all([newest(agent.id, about), findStarted(agent.id, about)]);
  const shown = last?.status === "failed" ? await newest(agent.id, about, "done") : last;
  const problem = last?.problem && explain({ code: last.problem });
  const { description = null, shown_in = null, section = null, popup = false } = agent.content as AgentContent;
  return {
    agent: { id: agent.id, name: agent.name, description, shown_in, section, popup },
    answers: shown?.answers ?? [],
    web: shown?.web ?? null,
    answered_at: shown?.created_at ?? null,
    problem: problem
      ? { title: problem.title, advice: canPass(problem) ? "Try again in a few minutes." : problem.advice }
      : null,
    started,
    /** Not while an event has it answer already. */
    is_due: !!shown_in && !started && isOld(agent, last),
  };
};

export type ReportOnPage = Awaited<ReturnType<typeof describe>>;

/** This person's agents for a record, with what each of them said about it. */
export const reportsAbout = async (userId: string, about: About): Promise<ReportOnPage[]> => {
  await assertSees(userId, about);
  const agents = await agentsFor(userId, about.module);
  return Promise.all(agents.map((agent) => describe(agent, about)));
};

const run = async (userId: string, agent: AutomationTemplate, about: About) => {
  const { module, record_id } = about;
  const { snapshot } = await readRecord(userId, module, record_id);
  const context = await contextFor(userId, await buildContext(module, record_id, snapshot, {}));
  const content = withDetails(agent.content as AgentContent, module, context);
  const shared = { agent_id: agent.id, ...about };
  if (!(await mayRun(content, userId, context))) {
    await AgentReport.create({ ...shared, status: "failed", problem: "no_permission", ms: 0 });
    return;
  }
  const start = Date.now();
  const reply = await askAgent(userId, content, await readFor(content, module, context));
  const work = { ...shared, ai: reply.ai, ms: Date.now() - start };
  await AgentReport.create(
    "problem" in reply
      ? { ...work, status: "failed", problem: reply.problem }
      : { ...work, status: "done", answers: answersInWords(content.answers, reply.values), web: reply.web ?? null },
  );
};

/** What is being asked right now. Two open pages wait for the same answer. */
const running = new Map<string, Promise<void>>();

/** Asks an agent about a record now, and gives back what the page shows after that. */
export const askAbout = async (userId: string, about: About, agentId: string): Promise<ReportOnPage> => {
  await assertSees(userId, about);
  const agent = (await agentsFor(userId, about.module)).find(({ id }) => id === agentId);
  if (!agent) throw createError("This agent is turned off, or no longer shown here. Reload the page", 404);
  const key = `${agentId} ${about.record_id}`;
  if (!running.has(key)) {
    running.set(
      key,
      run(userId, agent, about).finally(() => running.delete(key)),
    );
  }
  await running.get(key);
  return describe(agent, about);
};

/**
 * Keeps what an agent did in a run of an event, for the page of the record that
 * the agent is about. What the AI used is counted with the run.
 */
export const keepAnswer = async (step: AutomationStep, run: AutomationRun, transaction: Transaction) => {
  const { status, action, request, attempts, problem } = step;
  if (action.kind !== "agent" || (status !== "done" && status !== "failed")) return;
  const agent = await AutomationTemplate.findByPk(action.agent_id, { attributes: ["id", "module"], transaction });
  const record_id = agent && run.context[agent.module]?.id;
  if (!agent || !record_id) return;
  const said = request && "agent" in request ? request.agent : undefined;
  await AgentReport.create(
    {
      agent_id: agent.id,
      module: agent.module as ModuleKey,
      record_id: String(record_id),
      status,
      run_id: run.id,
      answers: said?.answers ?? [],
      web: said?.web ?? null,
      problem: problem?.code ?? null,
      ms: attempts.at(-1)?.ms ?? 0,
    },
    { transaction },
  );
};
