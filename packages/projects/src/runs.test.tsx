import { composeStories } from "@storybook/react-vite";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import type { LocalRun } from "./context.tsx";
import { forgetKept } from "./hooks.ts";
import { RunsPage } from "./pages/RunsPage.tsx";
import { RunList } from "./parts/RunList.tsx";
import * as stories from "./Runs.stories.tsx";
import { Demo, type Routes } from "./testing.tsx";
import { CHECKOUT_ROUTES, fakeTool, FORM, PERMISSION, RUN, RUNNER_ROUTES, SERVER_RUN, WORKFLOW_ROUTES, WORKFLOWS } from "./testing.workflows.tsx";

const user = userEvent.setup();
afterEach(() => {
  cleanup();
  forgetKept();
});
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

// Runs on a runner

function openWithRunner(options: { routes?: Routes; browser?: boolean; path?: string } = {}) {
  const posted: [string, unknown][] = [];
  const note = (path: string) => ({
    [`POST /api/v1/${path}`]: (body: unknown) => {
      posted.push([path, body]);
      return { body: { id: "s9" } };
    },
  });
  const posts = ["workflows/w1/runs", "workflows/w3/runs", "questions/q1/answer", "questions/q2/answer", "questions/q3/answer", "runs/s1/pause", "runs/s4/resume"];
  render(
    <Demo
      path={options.path ?? "/"}
      routes={{ ...WORKFLOW_ROUTES, ...RUNNER_ROUTES, ...Object.assign({}, ...posts.map(note)), ...options.routes }}
      workflows={options.browser ? undefined : fakeTool()}
    >
      {options.path ? undefined : <RunsPage />}
    </Demo>,
  );
  return posted;
}
/** Approvals take no answer in their first moment. */
const press = async (button: HTMLElement) => {
  await waitFor(() => expect(button).toHaveProperty("disabled", false));
  await user.click(button);
};

test("the user chooses where a workflow runs, and what they have written stays", async () => {
  const posted = openWithRunner();
  await user.click((await list("Start a workflow")).getByRole("button", { name: /^Start: Plan the project/ }));
  expect(await screen.findByRole("button", { name: "Go" })).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "On the server" }));
  expect(screen.queryByRole("button", { name: "Go" })).toBeNull();
  expect(screen.getByText("Project planner may change “Online applications”")).toBeTruthy();
  expect(screen.getByText("Ready: office")).toBeTruthy();
  await user.type(screen.getByLabelText("What is it about?"), "Forms");
  await user.click(screen.getByRole("button", { name: "On this computer" }));
  await user.click(screen.getByRole("button", { name: "On the server" }));
  await user.click(screen.getByRole("button", { name: "Start" }));
  await waitFor(() => expect(posted).toEqual([["workflows/w3/runs", { version: 1, task: "Forms" }]]));
});

test("a run is started for a computer of the user", async () => {
  const computers = [
    { id: "c1", name: "Desk", online: true },
    { id: "c2", name: "Laptop", online: false },
  ];
  const routes = {
    "GET /api/v1/projects/x1/workflows": () => ({ body: { ...WORKFLOWS, runners: [], computers } }),
    "GET /api/v1/projects/x2/workflows": () => ({ body: { ...WORKFLOWS, runners: [], computers } }),
  };
  const posted = openWithRunner({ browser: true, routes });
  await user.click((await list("Start a workflow")).getByRole("button", { name: /^Start: Build a feature/ }));
  // There is no other place to choose.
  expect(screen.queryByRole("button", { name: "On the server" })).toBeNull();
  expect(await screen.findByText("Ready: Desk")).toBeTruthy();
  expect(screen.getByText("The agents work with your files")).toBeTruthy();
  await user.selectOptions(screen.getByLabelText("Which computer?"), "Laptop");
  expect(screen.getByText("Laptop cannot be reached at the moment.")).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Start" }));
  await waitFor(() => expect(posted).toHaveLength(1));
  expect(posted[0]![1]).toMatchObject({ computer: "c2" });
});

test("agents that edit files are named before a start on the server", async () => {
  openWithRunner({ browser: true });
  await user.click((await list("Start a workflow")).getByRole("button", { name: /^Start: Build a feature/ }));
  expect(await screen.findByText(/^Developer should edit files/)).toBeTruthy();
  expect(screen.getByText("MCP servers: issues")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "On this computer" })).toBeNull();
});

test("a runner with a repository offers its files, one without is named", async () => {
  const runners = [
    { id: "n1", name: "office", online: true, repository: "github.com/shop/app" },
    { id: "n2", name: "cellar", online: false, repository: "" },
  ];
  openWithRunner({ browser: true, routes: { "GET /api/v1/projects/x1/workflows": () => ({ body: { ...WORKFLOWS, runners } }) } });
  await user.click((await list("Start a workflow")).getByRole("button", { name: /^Start: Build a feature/ }));
  expect(await screen.findByText("With the files of github.com/shop/app")).toBeTruthy();
  expect(screen.getByText("Works without files: cellar")).toBeTruthy();
  expect(screen.queryByText(/should edit files/)).toBeNull();
});

test("a run that has changed files shows its branch", async () => {
  openWithRunner({ path: "/workflows/w1/runs/r1", browser: true, routes: CHECKOUT_ROUTES });
  expect(await screen.findByText("persuader/build-a-feature-0a1b2c3d4e5f")).toBeTruthy();
  expect(screen.getByText(/^In github.com\/shop\/app/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Copy name" })).toBeTruthy();
});

test("questions of runners show all that an agent wants and are answered here", async () => {
  const posted = openWithRunner();
  const questions = await list("Waits for you");
  expect(questions.getByText("Create 2 work items on “Application form”")).toBeTruthy();
  expect(questions.getByText("Applicants go on later.")).toBeTruthy();
  await press(questions.getByRole("button", { name: "Allow" }));
  await waitFor(() => expect(posted).toEqual([["questions/q1/answer", { option: "allow_once" }]]));
  await user.type(questions.getByLabelText("Note"), "Too large");
  await user.click(questions.getByRole("button", { name: "Send back" }));
  await waitFor(() => expect(posted[1]).toEqual(["questions/q2/answer", { approved: false, note: "Too large" }]));
});

test("the form of an agent is filled in, and a run with one asks the user", async () => {
  const posted = openWithRunner({ routes: { "GET /api/v1/questions": () => ({ body: [FORM] }) } });
  const questions = await list("Waits for you");
  expect(questions.getByRole("heading", { name: "Planner: What comes first?" })).toBeTruthy();
  expect(questions.getByText("Two parts are left.\\u202e")).toBeTruthy();
  expect(await screen.findByText("Asks you")).toBeTruthy();
  await press(questions.getByRole("button", { name: "Send answer" }));
  expect(questions.getByText("Choose something.")).toBeTruthy();
  await user.click(questions.getByRole("radio", { name: "Upload" }));
  await press(questions.getByRole("button", { name: "Send answer" }));
  await waitFor(() => expect(posted).toEqual([["questions/q3/answer", { values: { first: ["upload"], days: 5 } }]]));
});

test("what somebody has filled in stays when the answer does not arrive", async () => {
  openWithRunner({
    routes: {
      "GET /api/v1/questions": () => ({ body: [FORM] }),
      "POST /api/v1/questions/q3/answer": () => ({ status: 500, body: { error: "internal", message: "Broken" } }),
    },
  });
  await user.click(await screen.findByRole("radio", { name: "Upload" }));
  await press(screen.getByRole("button", { name: "Send answer" }));
  expect(await screen.findByRole("button", { name: "Send answer" })).toBeTruthy();
  await waitFor(() => expect(screen.getByRole("radio", { name: "Upload" })).toHaveProperty("checked", true));
});

test("a question that is not about the project is shown as it is", async () => {
  const question = { ...PERMISSION, question: { ...PERMISSION.question, title: "Tool call: tickets/close\u202e", input: { id: 7 } } };
  openWithRunner({ routes: { "GET /api/v1/questions": () => ({ body: [question] }) } });
  expect(await screen.findByText("May the agent run “tickets/close\\u202e”?")).toBeTruthy();
  expect(screen.getByLabelText("Details").textContent).toContain('"id": 7');
});

test("runs on the server say what they wait for, and only what is possible is offered", async () => {
  const posted = openWithRunner();
  const runs = await list("On the server");
  expect(await runs.findAllByRole("listitem")).toHaveLength(4);
  expect(runs.getByText("Waits for a runner")).toBeTruthy();
  expect(await runs.findByText("Asks you")).toBeTruthy();
  expect(runs.getByText("The run has reached the cost limit of the runner.")).toBeTruthy();
  await user.click(runs.getByRole("button", { name: /^Continue/ }));
  await waitFor(() => expect(posted).toEqual([["runs/s4/resume", undefined]]));
});

test("who leads the project stops the run of somebody else, but does not continue it", async () => {
  const others = [
    { ...RUN, records: undefined, user_id: "2", state: "running", runner: SERVER_RUN.runner },
    { ...RUN, records: undefined, id: "r2", user_id: "2", state: "paused", runner: SERVER_RUN.runner },
  ];
  openWithRunner({ routes: { "GET /api/v1/workflows/w1/runs": () => ({ body: others }), "GET /api/v1/workflows/w3/runs": () => ({ body: [] }) } });
  const runs = await list("On the server");
  expect(await runs.findAllByRole("button", { name: /^End/ })).toHaveLength(2);
  expect(runs.getAllByRole("button", { name: /^Pause/ })).toHaveLength(1);
  expect(runs.queryByRole("button", { name: /^Continue/ })).toBeNull();
});

test("the page of a run on the server asks at its step", async () => {
  const posted = openWithRunner({ path: "/workflows/w3/runs/s1", browser: true });
  await press(await screen.findByRole("button", { name: "Reject" }));
  await waitFor(() => expect(posted).toEqual([["questions/q1/answer", { option: "reject_once" }]]));
  await user.click(screen.getByRole("button", { name: "Pause" }));
  await waitFor(() => expect(posted[1]).toEqual(["runs/s1/pause", undefined]));
});

test("a server without runners is not worse than before", async () => {
  open({ "GET /api/v1/questions": () => ({ status: 404, body: { error: "not_found" } }) });
  await list("Start a workflow");
  await waitFor(() => expect(screen.queryByText("Loading …")).toBeNull());
  expect(screen.queryByText("On the server")).toBeNull();
  expect(screen.queryByText("Waits for you")).toBeNull();
});
