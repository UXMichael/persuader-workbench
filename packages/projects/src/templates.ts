// Workflows to begin with. They become ordinary agents and workflows of the project, which the user changes as they like.
import type { Api, AgentDraft } from "./api.ts";
import type { Translate } from "./texts.ts";
import { emptyDefinition, freeWord, INPUT, placeholder, type Definition, type WorkflowAgent } from "./workflows.ts";

export const TEMPLATES = ["empty", "planner"] as const;
export type Template = (typeof TEMPLATES)[number];

/** Plans a project with the user, then fills its boards: one agent proposes, the user approves, another one creates. */
export function plannerDefinition(t: Translate, planner: string, assistant: string): Definition {
  const [plan, approval, create] = [t("template.plan"), t("template.approval"), t("template.create")];
  return {
    ...emptyDefinition(),
    start: { x: 24, y: 146 },
    steps: [
      { id: "plan", kind: "agent", name: plan, x: 200, y: 120, agent: planner, task: t("template.planTask", { input: placeholder(INPUT), plan: placeholder(plan) }), retry: true },
      { id: "approval", kind: "approval", name: approval, x: 520, y: 120, task: t("template.approvalTask", { plan: placeholder(plan) }) },
      {
        id: "create",
        kind: "agent",
        name: create,
        x: 880,
        y: 120,
        agent: assistant,
        task: t("template.createTask", { plan: placeholder(plan) }),
        // It does not run twice without the user seeing why.
        retry: false,
      },
    ],
    lines: [
      { id: "l1", from: "start", to: "plan" },
      { id: "l2", from: "plan", to: "approval" },
      { id: "l3", from: "approval", to: "create", outcome: "approved" },
      { id: "l4", from: "approval", to: "plan", outcome: "returned" },
    ],
  };
}

/** Creates the workflow with its agents and gives its id. When something fails, no agent of it stays behind. */
export async function createPlanner(
  api: Api,
  t: Translate,
  project: string,
  { name, description }: { name: string; description: string },
  agents: readonly WorkflowAgent[],
): Promise<string> {
  const created: string[] = [];
  const create = async (draft: AgentDraft) => {
    const { id } = await api.createAgent(project, draft);
    created.push(id);
    return id;
  };
  const free = (name: string) =>
    freeWord(
      agents.map((agent) => agent.name),
      name,
    );
  try {
    const planner = await create({
      name: free(t("template.planner")),
      description: t("template.plannerAbout"),
      definition: { role: t("template.plannerRole"), mode: "ask", project: "read", servers: [] },
    });
    const assistant = await create({
      name: free(t("template.assistant")),
      description: t("template.assistantAbout"),
      definition: { role: t("template.assistantRole"), mode: "ask", project: "write", servers: [] },
    });
    const definition = plannerDefinition(t, planner, assistant);
    return (await api.createWorkflow(project, { name, description, definition })).id;
  } catch (error) {
    await Promise.allSettled(created.map((id) => api.deleteAgent(project, id)));
    throw error;
  }
}
