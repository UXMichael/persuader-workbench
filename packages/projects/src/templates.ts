// Workflows to begin with. They become ordinary agents and workflows of the project, which the user changes as they like.
import { arrangeFlow } from "@uxmichael/glut";
import type { Api } from "./api.ts";
import type { Key, Translate } from "./texts.ts";
import {
  emptyDefinition,
  freeWord,
  INPUT,
  placeholder,
  START,
  type AgentDefinition,
  type Definition,
  type FlowLine,
  type FlowStep,
  type WorkflowAgent,
  type WorkflowProposal,
} from "./workflows.ts";

type Role = "planner" | "assistant" | "architect" | "developer" | "reviewer" | "tester" | "analyst" | "writer" | "risks";
const ASK = { mode: "ask" } as const;
/** What they may do. Their texts are `template.agents.<role>`. */
const AGENTS: Record<Role, Pick<AgentDefinition, "mode" | "project">> = {
  planner: { ...ASK, project: "read" },
  assistant: { ...ASK, project: "write" },
  architect: { ...ASK, project: "none" },
  developer: { mode: "code", project: "none" },
  reviewer: { ...ASK, project: "none" },
  tester: { ...ASK, project: "read" },
  analyst: { ...ASK, project: "read" },
  writer: { ...ASK, project: "read" },
  risks: { ...ASK, project: "read" },
};

/** A step of an agent, a decision of one, or an approval. */
type Step = { by: Role } | { decides: Role } | "approval";
/** `from to`, with the id of a way after a decision or `returned` after an approval. */
type Line = readonly [from: string, to: string, way?: string];
interface Outline {
  steps: Record<string, Step>;
  lines: readonly Line[];
}

/** Steps and ways are named by the texts `template.<template>.steps` and `.ways`. */
const OUTLINES = {
  planner: {
    steps: { plan: { by: "planner" }, approval: "approval", create: { by: "assistant" } },
    lines: [[START, "plan"], ["plan", "approval"], ["approval", "create"], ["approval", "plan", "returned"]],
  },
  feature: {
    steps: {
      plan: { by: "architect" },
      approval: "approval",
      build: { by: "developer" },
      review: { by: "reviewer" },
      decide: { decides: "reviewer" },
      report: { by: "architect" },
    },
    lines: [
      [START, "plan"],
      ["plan", "approval"],
      ["approval", "build"],
      ["approval", "plan", "returned"],
      ["build", "review"],
      ["review", "decide"],
      ["decide", "report", "good"],
      ["decide", "build", "again"],
    ],
  },
  review: {
    steps: { mistakes: { by: "reviewer" }, security: { by: "reviewer" }, report: { by: "reviewer" } },
    lines: [[START, "mistakes"], [START, "security"], ["mistakes", "report"], ["security", "report"]],
  },
  triage: {
    steps: {
      examine: { by: "analyst" },
      sort: { decides: "analyst" },
      bug: { by: "assistant" },
      wish: { by: "assistant" },
      ask: { by: "analyst" },
    },
    lines: [
      [START, "examine"],
      ["examine", "sort"],
      ["sort", "bug", "bug"],
      ["sort", "wish", "wish"],
      ["sort", "ask", "unclear"],
    ],
  },
  tests: {
    steps: { plan: { by: "tester" }, approval: "approval", create: { by: "assistant" } },
    lines: [[START, "plan"], ["plan", "approval"], ["approval", "create"], ["approval", "plan", "returned"]],
  },
  meeting: {
    steps: { minutes: { by: "writer" }, approval: "approval", create: { by: "assistant" } },
    lines: [[START, "minutes"], ["minutes", "approval"], ["approval", "create"], ["approval", "minutes", "returned"]],
  },
  release: {
    steps: { collect: { by: "writer" }, write: { by: "writer" }, approval: "approval", create: { by: "assistant" } },
    lines: [[START, "collect"], ["collect", "write"], ["write", "approval"], ["approval", "create"], ["approval", "write", "returned"]],
  },
  risks: {
    steps: {
      technology: { by: "risks" },
      schedule: { by: "risks" },
      people: { by: "risks" },
      report: { by: "risks" },
      approval: "approval",
      create: { by: "assistant" },
    },
    lines: [
      [START, "technology"],
      [START, "schedule"],
      [START, "people"],
      ["technology", "report"],
      ["schedule", "report"],
      ["people", "report"],
      ["report", "approval"],
      ["approval", "create"],
      ["approval", "report", "returned"],
    ],
  },
} satisfies Record<string, Outline>;

export type Template = "empty" | keyof typeof OUTLINES;
export const TEMPLATES = ["empty", ...(Object.keys(OUTLINES) as (keyof typeof OUTLINES)[])] as const;

const roleOf = (step: Step) => (step === "approval" ? null : "by" in step ? step.by : step.decides);
const rolesOf = (template: keyof typeof OUTLINES): Role[] => {
  const roles = Object.values<Step>(OUTLINES[template].steps).flatMap((step) => roleOf(step) ?? []);
  return [...new Set(roles)];
};

/** Whether its agents need access to the project, which an older server does not know. */
export const needsProject = (template: Template) =>
  template !== "empty" && rolesOf(template).some((role) => AGENTS[role].project !== "none");

/** In columns from the start. */
export function tidied(definition: Definition): Definition {
  const places = arrangeFlow([{ id: START, ...definition.start, point: true }, ...definition.steps], definition.lines);
  return {
    ...definition,
    start: places.get(START) ?? definition.start,
    steps: definition.steps.map((step) => ({ ...step, ...places.get(step.id) })),
  };
}

/** Places the steps of a proposal. As long as all are known they stay where the user has put them. */
export const withNewSteps = (next: Definition, before: Definition): Definition =>
  next.steps.every(({ id }) => before.steps.some((step) => step.id === id)) ? next : tidied(next);

/** Creates the agents of a proposal and gives its drawing with them. When something fails, none of them stays behind. */
export async function createProposed(
  { agents, definition }: Pick<WorkflowProposal, "agents" | "definition">,
  api: Api,
  project: string,
  existing: readonly WorkflowAgent[],
): Promise<Definition> {
  const names = existing.map((agent) => agent.name);
  const ids = new Map<string, string>();
  try {
    for (const { id, name, description, definition } of agents) {
      const free = freeWord(names, name);
      names.push(free);
      ids.set(id, (await api.createAgent(project, { name: free, description, definition })).id);
    }
  } catch (error) {
    await Promise.allSettled([...ids.values()].map((id) => api.deleteAgent(project, id)));
    throw error;
  }
  const steps = definition.steps.map((step) =>
    "agent" in step && step.agent ? { ...step, agent: ids.get(step.agent) ?? step.agent } : step,
  );
  return { ...definition, steps };
}

/** The drawing of a template; `agentOf` gives the id of the agent with a role. */
export function definitionOf(template: Template, t: Translate, agentOf: (role: Role) => string): Definition {
  if (template === "empty") return emptyDefinition();
  const { steps, lines }: Outline = OUTLINES[template];
  // The texts of a template are keys that the outline builds; a test reads all of them.
  const text = (key: string, values?: Record<string, string>) => t(`template.${template}.${key}` as Key, values);
  const names = Object.fromEntries(Object.keys(steps).map((id) => [id, placeholder(text(`steps.${id}.name`))]));
  return tidied({
    ...emptyDefinition(),
    steps: Object.entries(steps).map(([id, step]): FlowStep => {
      const name = text(`steps.${id}.name`);
      const base = { id, name, x: 0, y: 0, task: text(`steps.${id}.task`, { ...names, input: placeholder(INPUT) }) };
      if (step === "approval") return { ...base, kind: "approval" };
      if ("decides" in step) return { ...base, kind: "decision", by: "agent", agent: agentOf(step.decides) };
      // One that changes something does not run twice without the user seeing why.
      const { mode, project } = AGENTS[step.by];
      return { ...base, kind: "agent", agent: agentOf(step.by), retry: mode === "ask" && project !== "write" };
    }),
    lines: lines.map(([from, to, way], index): FlowLine => {
      const line = { id: `l${index + 1}`, from, to };
      if (from in steps && steps[from] === "approval") return { ...line, outcome: way === "returned" ? "returned" : "approved" };
      return way ? { ...line, name: text(`ways.${way}`) } : line;
    }),
  });
}

/** Creates the workflow with its agents and gives its id. When something fails, no agent of it stays behind. */
export async function createFrom(
  template: Template,
  api: Api,
  t: Translate,
  project: string,
  { name, description }: { name: string; description: string },
  agents: readonly WorkflowAgent[],
): Promise<string> {
  const created: string[] = [];
  const ids = new Map<Role, string>();
  try {
    for (const role of template === "empty" ? [] : rolesOf(template)) {
      const name = t(`template.agents.${role}.name`);
      const definition: AgentDefinition = { ...AGENTS[role], role: t(`template.agents.${role}.role`), servers: [] };
      // The one of another template, as long as nobody has changed it.
      const same = agents.find((agent) => agent.name === name && isSame(agent.definition, definition));
      if (same) {
        ids.set(role, same.id);
        continue;
      }
      const free = freeWord(
        agents.map((agent) => agent.name),
        name,
      );
      const { id } = await api.createAgent(project, {
        name: free,
        description: t(`template.agents.${role}.about`),
        definition,
      });
      created.push(id);
      ids.set(role, id);
    }
    const definition = definitionOf(template, t, (role) => ids.get(role)!);
    return (await api.createWorkflow(project, { name, description, definition })).id;
  } catch (error) {
    await Promise.allSettled(created.map((id) => api.deleteAgent(project, id)));
    throw error;
  }
}

/** The server leaves out what is empty. */
const isSame = (one: AgentDefinition, other: AgentDefinition) =>
  one.role === other.role &&
  one.mode === other.mode &&
  (one.project ?? "none") === (other.project ?? "none") &&
  !one.model &&
  !one.servers?.length;
