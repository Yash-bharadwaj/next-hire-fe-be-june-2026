import { AgentReport, AutomationTemplate, BusinessPartner } from "../models";
import { createError } from "../utils/appError";
import { contextFor } from "./access";
import { answersInWords, askAgent, mayRun, readFor, REPORT_PLACES, withDetails } from "./agents";
import { plainFields } from "./catalogue";
import { buildContext } from "./context";
import { canPass, explain } from "./problems";
import type { AgentContent } from "./types";

/*
 * Agents that answer on the page of a client, under "What's New", instead of in
 * an event. Everyone sees the answers of their own agents. When somebody opens
 * the tab, the app asks the agents whose answer is a day old, or who were changed
 * since. Nothing runs while nobody looks, because every question costs money.
 */

const PLACE = REPORT_PLACES.find(({ key }) => key === "whats_new")!;
const STAYS_NEW = 24 * 60 * 60 * 1000;

const agentsOf = async (userId: string) => {
  const own = await AutomationTemplate.findAll({
    where: { created_by: userId, kind: "agent", module: PLACE.module, is_active: true },
    order: [["name", "ASC"]],
  });
  return own.filter(({ content }) => (content as AgentContent).shown_in === PLACE.key);
};

const newest = (agentId: string, clientId: string, status?: AgentReport["status"]) =>
  AgentReport.findOne({
    where: { agent_id: agentId, business_partner_id: clientId, ...(status && { status }) },
    order: [["created_at", "DESC"]],
  });

const isDue = (agent: AutomationTemplate, last: AgentReport | null) =>
  !last || Date.now() - last.created_at.getTime() > STAYS_NEW || last.created_at < agent.updated_at;

/** The last answer of an agent, and what went wrong if it was asked once more since. */
const describe = async (agent: AutomationTemplate, clientId: string) => {
  const last = await newest(agent.id, clientId);
  const shown = last?.status === "failed" ? await newest(agent.id, clientId, "done") : last;
  const problem = last?.problem && explain({ code: last.problem });
  return {
    agent: { id: agent.id, name: agent.name, description: (agent.content as AgentContent).description ?? null },
    answers: shown?.answers ?? [],
    web: shown?.web ?? null,
    answered_at: shown?.created_at ?? null,
    problem: problem
      ? { title: problem.title, advice: canPass(problem) ? "Try again in a few minutes." : problem.advice }
      : null,
    is_due: isDue(agent, last),
  };
};

export type ReportOnPage = Awaited<ReturnType<typeof describe>>;

/** What this person's agents know about a client. */
export const reportsAbout = async (userId: string, clientId: string): Promise<ReportOnPage[]> =>
  Promise.all((await agentsOf(userId)).map((agent) => describe(agent, clientId)));

const run = async (userId: string, agent: AutomationTemplate, clientId: string) => {
  const { module } = PLACE;
  const client = await BusinessPartner.findByPk(clientId);
  if (!client) throw createError("Business partner not found", 404);
  const details = plainFields(module, (name) => client.get(name));
  const context = await contextFor(userId, await buildContext(module, clientId, details, {}));
  const content = withDetails(agent.content as AgentContent, module, context);
  const about = { agent_id: agent.id, business_partner_id: clientId };
  if (!(await mayRun(content, userId, context))) {
    await AgentReport.create({ ...about, status: "failed", problem: "no_permission", ms: 0 });
    return;
  }
  const start = Date.now();
  const reply = await askAgent(userId, content, await readFor(content, module, context));
  const shared = { ...about, ai: reply.ai, ms: Date.now() - start };
  await AgentReport.create(
    "problem" in reply
      ? { ...shared, status: "failed", problem: reply.problem }
      : { ...shared, status: "done", answers: answersInWords(content.answers, reply.values), web: reply.web ?? null },
  );
};

/** What is being asked right now. Two open pages wait for the same answer. */
const running = new Map<string, Promise<void>>();

/** Asks an agent about a client now, and gives back what the page shows after that. */
export const askAbout = async (userId: string, clientId: string, agentId: string): Promise<ReportOnPage> => {
  const agent = (await agentsOf(userId)).find(({ id }) => id === agentId);
  if (!agent) throw createError("This agent is turned off, or no longer shown here. Reload the page", 404);
  const key = `${agentId} ${clientId}`;
  if (!running.has(key)) {
    running.set(
      key,
      run(userId, agent, clientId).finally(() => running.delete(key)),
    );
  }
  await running.get(key);
  return describe(agent, clientId);
};
