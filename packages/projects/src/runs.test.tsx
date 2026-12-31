import { composeStories } from "@storybook/react-vite";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import type { LocalRun } from "./context.tsx";
import { RunsPage } from "./pages/RunsPage.tsx";
import { RunList } from "./parts/RunList.tsx";
import * as stories from "./Runs.stories.tsx";
import { Demo, type Routes } from "./testing.tsx";
import { fakeTool, RUN, WORKFLOW_ROUTES, WORKFLOWS } from "./testing.workflows.tsx";

const user = userEvent.setup();
afterEach(cleanup);
const list = async (name: string) => within(await screen.findByRole("list", { name }));

function open(routes: Routes = {}, runs: LocalRun[] = []) {
  const visited: string[] = [];
  render(
    <Demo
      path="/"
      routes={{ ...WORKFLOW_ROUTES, ...routes }}
      workflows={fakeTool(runs)}
      onNavigate={(path) => visited.push(path)}
    >
      <RunsPage />
    </Demo>,
  );
  return visited;
}

test.each(Object.entries(composeStories(stories)))("the story %s has no error", async (_, Story) => {
  render(<Story />);
  await waitFor(() => expect(screen.queryByText(/^(Loading|Wird geladen)/)).toBeNull());
  expect(screen.queryByText(/did not work|hat nicht geklappt/)).toBeNull();
});

test("a workflow of any project starts here, one with gaps only opens", async () => {
  const visited = open();
  const workflows = await list("Start a workflow");
  expect(workflows.queryByRole("button", { name: /^Start: Fix a bug/ })).toBeNull();
  await user.click(workflows.getByRole("button", { name: /^Start: Build a feature/ }));
  await user.click(await screen.findByRole("button", { name: "Go" }));
  await waitFor(() => expect(screen.queryByRole("button", { name: "Go" })).toBeNull());
  expect(visited).toEqual([]);
  await user.click(workflows.getByRole("button", { name: /^Show: Fix a bug/ }));
  expect(visited).toEqual(["/workflows/w2"]);
});

test("whoever may only look at a project starts nothing in it", async () => {
  open({ "GET /api/v1/projects/x1/workflows": () => ({ body: { ...WORKFLOWS, work: false } }) });
  expect((await list("Start a workflow")).queryByRole("button", { name: /^Start/ })).toBeNull();
});

test("the last runs come from the server, and what goes on here is not among them", async () => {
  const visited = open(
    { "GET /api/v1/workflows/w1/runs": () => ({ body: [RUN, { ...RUN, id: "r2", state: "done" }] }) },
    [{ ...RUN, state: "running" }],
  );
  const runs = await list("Last runs");
  await waitFor(() => expect(runs.getAllByRole("listitem")).toHaveLength(1));
  await user.click(runs.getByRole("button", { name: /^Show: Build a feature/ }));
  expect(visited).toEqual(["/workflows/w1/runs/r2"]);
});

test("a run pauses, goes on and ends only after a question", async () => {
  const calls: unknown[][] = [];
  const show = (state: LocalRun["state"]) => (
    <RunList label="Open" tool={fakeTool([], calls)} runs={[{ run: { ...RUN, state }, name: "Build a feature" }]} />
  );
  const { rerender } = render(show("running"));
  await user.click(screen.getByRole("button", { name: /^Pause/ }));
  expect(screen.queryByRole("button", { name: /^Continue/ })).toBeNull();
  rerender(show("paused"));
  await user.click(screen.getByRole("button", { name: /^Continue/ }));
  await user.click(screen.getByRole("button", { name: /^End: / }));
  expect(calls).toEqual([["pause", "r1"], ["resume", "r1"]]);
  const yes = screen.getByRole("button", { name: "End" });
  await waitFor(() => expect(yes).toHaveProperty("disabled", false));
  await user.click(yes);
  await waitFor(() => expect(calls.at(-1)).toEqual(["cancel", "r1"]));
});

test("a run that cannot be stopped says why", async () => {
  const tool = { ...fakeTool(), pause: () => Promise.reject("the run is over") };
  render(<RunList label="Open" tool={tool} runs={[{ run: { ...RUN, state: "running" }, name: "Build a feature" }]} />);
  await user.click(screen.getByRole("button", { name: /^Pause/ }));
  expect(await screen.findByText("the run is over")).toBeTruthy();
});
