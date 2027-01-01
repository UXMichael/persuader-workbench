import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import type { WorkflowTool } from "./context.tsx";
import { forgetKept } from "./hooks.ts";
import { forgetDrafts } from "./pages/WorkflowPage.tsx";
import { Demo, type Routes } from "./testing.tsx";
import { DEFINITION, fakeTool, PROPOSAL, WORKFLOW, WORKFLOW_ROUTES } from "./testing.workflows.tsx";
import type { Definition, ProjectWorkflows } from "./workflows.ts";

const user = userEvent.setup();
afterEach(() => {
  cleanup();
  forgetKept();
  forgetDrafts();
});

const button = (name: string | RegExp) => screen.getByRole("button", { name });
const AGENTS = "POST /api/v1/projects/x1/agents";

async function open(more: Partial<WorkflowTool> = {}, routes: Routes = {}) {
  const calls: unknown[][] = [];
  const sent: [string, unknown][] = [];
  const answer = (name: string, body: unknown) => ({
    [name]: (value: unknown) => {
      sent.push([name, value]);
      return { body };
    },
  });
  render(
    <Demo
      path="/workflows/w1"
      workflows={{ ...fakeTool([], calls), ...more }}
      routes={{
        ...WORKFLOW_ROUTES,
        ...answer(AGENTS, { id: "a9" }),
        ...answer("DELETE /api/v1/projects/x1/agents/a9", null),
        ...answer("PUT /api/v1/workflows/w1", null),
        ...routes,
      }}
    />,
  );
  await user.click(await screen.findByRole("button", { name: "Assistant" }));
  return { calls, sent };
}
async function wish(text: string) {
  await user.type(screen.getByLabelText(/^What shall/), text);
  await user.click(button("Propose"));
}
const proposal = async () => within(await screen.findByRole("region", { name: "Proposal" }));

test("a proposal shows what is new and counts only once the user has taken it over", async () => {
  const { calls, sent } = await open();
  await user.selectOptions(screen.getByLabelText("Model"), "local/qwen3-coder");
  await wish("Check the texts, too");
  const shown = await proposal();
  expect(calls[0]!.slice(0, 5)).toEqual(["draft", "w1", "Check the texts, too", "local/qwen3-coder", "Online applications"]);
  expect(shown.getByText("Without these steps: Handbook")).toBeTruthy();
  const agent = within(shown.getByRole("listitem", { name: "Translator" }));
  expect(agent.getByText("Only reads")).toBeTruthy();
  await user.click(button(/^Texts/));
  expect(screen.getByText("Check the texts of {{Code}}.")).toBeTruthy();
  expect(sent).toEqual([]);

  await user.click(button("Take over"));
  await screen.findByText("Not saved");
  expect(sent).toEqual([[AGENTS, { name: "Translator", description: expect.any(String), definition: PROPOSAL.agents[0]!.definition }]]);
  await user.click(button("Save"));
  await waitFor(() => expect(sent).toHaveLength(2));
  const { definition } = sent[1]![1] as { definition: Definition };
  const texts = definition.steps.find(({ name }) => name === "Texts")!;
  expect(texts).toMatchObject({ agent: "a9" });
  // It has a place of its own by then.
  expect(new Set(definition.steps.map(({ x, y }) => `${x} ${y}`)).size).toBe(definition.steps.length);
  await user.click(button("Undo"));
  expect(button(/^Handbook/)).toBeTruthy();
});

test("the next wish builds on the proposal, and a discarded one leaves nothing", async () => {
  const { calls, sent } = await open();
  await wish("Texts");
  await proposal();
  await wish("Shorter");
  await waitFor(() => expect(calls).toHaveLength(2));
  const all = calls[1]![5] as ProjectWorkflows;
  expect(all.agents.map(({ id }) => id)).toContain("new1");
  expect(all.workflows.find(({ id }) => id === "w1")!.definition.steps.map(({ name }) => name)).toContain("Texts");
  await proposal();
  await user.click(button("Discard"));
  expect(screen.queryByRole("region", { name: "Proposal" })).toBeNull();
  expect(button(/^Handbook/)).toBeTruthy();
  await user.click(button("Back to the drawing"));
  expect(screen.queryByText("Not saved")).toBeNull();
  expect(sent).toEqual([]);
});

test("the user stops a model, and sees why there is no proposal", async () => {
  let signal: AbortSignal | undefined;
  const answers = [
    () => new Promise<never>(() => {}),
    () => Promise.reject(new Error("the model proposed no workflow")),
  ];
  await open({
    draft: (...values) => {
      signal = values[5];
      return answers.shift()!();
    },
  });
  await wish("Texts");
  await user.click(button("Stop"));
  expect(signal!.aborted).toBe(true);
  // What they have written is still there.
  await user.click(button("Propose"));
  expect(await screen.findByText("the model proposed no workflow")).toBeTruthy();
});

test("when an agent cannot be created, none stays behind and the proposal does", async () => {
  let count = 0;
  const second = { ...PROPOSAL.agents[0]!, id: "new2", name: "Editor" };
  const { sent } = await open(
    { draft: async () => ({ ...PROPOSAL, agents: [...PROPOSAL.agents, second] }) },
    { [AGENTS]: () => (++count === 1 ? { body: { id: "a9" } } : { status: 500, body: { error: { code: "internal", message: "no" } } }) },
  );
  await wish("Texts");
  await proposal();
  await user.click(button("Take over"));
  await waitFor(() => expect(sent.map(([name]) => name)).toEqual(["DELETE /api/v1/projects/x1/agents/a9"]));
  expect((await proposal()).getByRole("button", { name: "Take over" })).toBeTruthy();
});

test("who may only look, or has no model, gets no assistant", async () => {
  const routes = { ...WORKFLOW_ROUTES, "GET /api/v1/workflows/w1": () => ({ body: { ...WORKFLOW, definition: DEFINITION, work: false } }) };
  render(<Demo path="/workflows/w1" workflows={fakeTool()} routes={routes} />);
  await screen.findByText(/You can look at this workflow/);
  expect(screen.queryByRole("button", { name: "Assistant" })).toBeNull();
  cleanup();
  render(<Demo path="/workflows/w1" routes={WORKFLOW_ROUTES} />);
  await screen.findByRole("button", { name: "History" });
  expect(screen.queryByRole("button", { name: "Assistant" })).toBeNull();
});
