import { AgentReport, AutomationTemplate } from "../models";
import { createError } from "../utils/appError";
import { contextFor, maySee } from "./access";
import { answersInWords, askAgent, mayRun, readFor, withDetails } from "./agents";
import { MODULES, type ModuleKey } from "./catalogue";
import { buildContext } from "./context";
import { canPass, explain } from "./problems";
import { readRecord } from "./sample";
import type { AgentContent } from "./types";

/*
 * Agents that answer on the page of a record, instead of in an event. Everyone
 * has their own agents there, those that are turned on for this kind of record,
 * and sees their answers. An agent works when somebody presses Run. Only one that
 * has a place that is kept new, such as "What's New" of a client, is asked by the
 * app itself: when the place is opened, and the last answer is a day old or from
 * before the agent was changed. Nothing runs while nobody looks, because every
 * question costs money.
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

/** The last answer of an agent, and what went wrong if it was asked once more since. */
const describe = async (agent: AutomationTemplate, about: About) => {
  const last = await newest(agent.id, about);
  const shown = last?.status === "failed" ? await newest(agent.id, about, "done") : last;
  const problem = last?.problem && explain({ code: last.problem });
  const { description = null, shown_in = null } = agent.content as AgentContent;
  return {
    agent: { id: agent.id, name: agent.name, description, shown_in },
    answers: shown?.answers ?? [],
    web: shown?.web ?? null,
    answered_at: shown?.created_at ?? null,
    problem: problem
      ? { title: problem.title, advice: canPass(problem) ? "Try again in a few minutes." : problem.advice }
      : null,
    is_due: !!shown_in && isOld(agent, last),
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
