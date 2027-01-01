import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import * as api from "./api";
import { App } from "./App";
import { startWith } from "./testing";
import { forgetRuns } from "./workflows";

vi.mock("./api", async (original) => {
  const real = await original<typeof api>();
  const mocked = Object.entries(real).map(([name, value]) => [
    name,
    typeof value === "function" ? vi.fn(async () => undefined) : value,
  ]);
  return Object.fromEntries(mocked);
});

const user = userEvent.setup();
const click = async (name: string | RegExp) => user.click(await screen.findByRole("button", { name }));
const SERVER = "https://persuader.example.com/";
const DATE = "2026-12-28T10:00:00Z";
const ME = { id: "1", name: "Ada", role: "user", state: "active" };
const TEAM = { id: "t1", name: "Web", members: [{ id: "1", name: "Ada", role: "member", active: true }] };
const BOARD = { id: "b1", project_id: "x1", name: "Forms", team_id: "t1", version: 1, revision: 1 };
const PROJECT = {
  id: "x1",
  name: "Portal",
  teams: [TEAM],
  boards: [{ ...BOARD, open: 2, done: 0 }],
};
const item = (number: number, title: string, assignee_id: string | null) => ({
  number,
  title,
  assignee_id,
  assignee: assignee_id && "Ada",
  kind: "task",
  description: "",
  lane: "ready",
  author: "Ada",
  comments: 0,
  version: 1,
  created_at: DATE,
  updated_at: DATE,
});
const teamCard = () => screen.getByRole("button", { name: /^My Team/ }).closest("li")!;
/** The answers of the server by path. */
let routes: Record<string, { status?: number; body?: unknown }>;

beforeEach(() => {
  vi.clearAllMocks();
  forgetRuns();
  startWith({ server: SERVER });
  vi.mocked(api.guardClose).mockResolvedValue(() => {});
  vi.mocked(api.connectLive).mockReturnValue(() => ({ send: () => {}, close: () => {} }));
  vi.mocked(api.listExtensions).mockResolvedValue({ installed: [], problems: [], catalog: [], sources: {} });
  vi.mocked(api.loadConfig).mockResolvedValue({ layers: [], repository: null, environment: [] });
  vi.mocked(api.listServers).mockResolvedValue([]);
  routes = {
    "/api/v1/me": { body: ME },
    "/api/v1/projects": { body: [PROJECT] },
    "/api/v1/boards/b1": {
      body: {
        ...BOARD,
        project: { id: "x1", name: "Portal" },
        teams: [TEAM],
        roles: [],
        items: [item(1, "Upload a file", "1"), item(2, "Not mine", null)],
        manage: false,
        work: true,
      },
    },
  };
  vi.mocked(api.requestServer).mockImplementation(async (_server, _method, path) => ({
    status: 200,
    body: null,
    ...(routes[path] ?? { status: 404, body: { error: "not_found" } }),
  }));
});
afterEach(cleanup);

test("the cards count the user's work, and ToDo leads to a work item on its board", async () => {
  render(<App />);
  await click("Dashboard");
  expect((await screen.findByText("1 open")).closest("li")!.textContent).toContain("ToDo");
  await waitFor(() => expect(teamCard().textContent).toContain("Projects1Boards1"));
  await click(/^ToDo/);
  await user.click(await screen.findByRole("button", { name: "Upload a file" }));
  // The page "Projects" shows the board with the item.
  expect(await screen.findByRole("dialog", { name: "Upload a file" })).toBeTruthy();
  await click("Dashboard");
  const table = within(await screen.findByRole("table", { name: "ToDo" }));
  expect(table.queryByText("Not mine")).toBeNull();
  await click("Back to the dashboard");
  expect(await screen.findByRole("button", { name: /^My Team/ })).toBeTruthy();
});

test("portfolios, projects and what is below them lead back to the cards, teams do not", async () => {
  render(<App />);
  for (const area of [/^Portfolios/, /^Projects/]) {
    await click("Dashboard");
    await click(area);
    await click("Back to the dashboard");
    await waitFor(() => expect(teamCard()).toBeTruthy());
  }
  // From a board the link leads to the cards, too, not to the list from which it was opened.
  await click(/^ToDo/);
  await click("Upload a file");
  await screen.findByRole("dialog", { name: "Upload a file" });
  await click("Back to the dashboard");
  await waitFor(() => expect(teamCard()).toBeTruthy());
  // They have an entry of their own in the navigation.
  await click("Teams");
  await screen.findByText("Ada at persuader.example.com");
  expect(screen.queryByRole("button", { name: "Back to the dashboard" })).toBeNull();
});

test("My Team counts the projects of the user's teams, also those without a board", async () => {
  const others = { ...TEAM, id: "t2", members: [{ id: "2", name: "Bob", role: "member", active: true }] };
  const second = { ...TEAM, id: "t3", name: "Data" };
  const body = [
    // Two teams of the user in one project count once.
    { ...PROJECT, teams: [TEAM, second] },
    { ...PROJECT, id: "x2", name: "Empty", boards: [] },
    { ...PROJECT, id: "x3", name: "Of others", teams: [others] },
  ];
  routes["/api/v1/projects"] = { body };
  render(<App />);
  await click("Dashboard");
  await waitFor(() => expect(teamCard().textContent).toContain("Projects2Boards1"));
});

test("the bar at the top says who is signed in, and when the session has ended", async () => {
  render(<App />);
  await user.click(await screen.findByRole("button", { name: "Signed in as Ada at persuader.example.com" }));
  expect(await screen.findByText("Ada at persuader.example.com")).toBeTruthy();
  routes["/api/v1/me"] = { status: 401, body: { error: "sign_in_required" } };
  await click("Dashboard");
  expect(await screen.findByRole("button", { name: "Not signed in at persuader.example.com" })).toBeTruthy();
});

test("My Team shows the boards of the user's teams", async () => {
  render(<App />);
  await click("Dashboard");
  await click(/^My Team/);
  await user.click(within(await screen.findByRole("list", { name: "Boards: Web" })).getByRole("button", { name: "Forms" }));
  expect(await screen.findByRole("heading", { name: "Forms" })).toBeTruthy();
});

test("without a server the dashboard leads to the sign-in", async () => {
  startWith({ server: null });
  render(<App />);
  await click("Dashboard");
  await screen.findByText("You are not signed in to a persuader-server.");
  expect(api.requestServer).not.toHaveBeenCalled();
  await click("Connect to a server");
  expect(await screen.findByLabelText("Address of the server")).toBeTruthy();
});

test("an ended session is told, and signing in again starts at the choice of the server", async () => {
  routes["/api/v1/me"] = { status: 401, body: { error: "sign_in_required" } };
  render(<App />);
  await click("Dashboard");
  await screen.findByText("Your session has ended.");
  await click("Sign in again");
  expect(await screen.findByLabelText("Address of the server")).toBeTruthy();
  expect(api.changeSettings).toHaveBeenLastCalledWith({ kind: "server", url: null });
});

test("the dashboard is in the language of the app", async () => {
  startWith({ server: SERVER, language: "de" });
  render(<App />);
  await click("Dashboard");
  expect(await screen.findByText("1 offen")).toBeTruthy();
  await click(/^ToDo/);
  await screen.findByRole("table", { name: "ToDo" });
  await click("Zurück zum Dashboard");
  expect(await screen.findByRole("button", { name: /^ToDo/ })).toBeTruthy();
});

const RUN: api.WorkflowRun = {
  id: "r1",
  server: SERVER,
  name: "Build a feature",
  workflow_id: "w1",
  workflow_version: 1,
  user_id: "1",
  user: "Ada",
  state: "running",
  task: "",
  started_at: DATE,
  updated_at: DATE,
  records: [],
};
const runHere = (run: Partial<api.WorkflowRun> = {}) =>
  vi.mocked(api.watchRuns).mockImplementation(async (tell) => tell({ type: "run", run: { ...RUN, ...run } }));

test("the overview of the workflows is on the dashboard, and a run stops there", async () => {
  runHere();
  render(<App />);
  await click("Dashboard");
  const card = await screen.findByRole("button", { name: /^Agent workflows/ });
  expect(card.closest("li")!.textContent).toContain("1 open");
  expect(within(screen.getAllByRole("navigation")[0]!).queryByText(/workflows/i)).toBeNull();
  await user.click(card);
  await screen.findByText("There are no workflows yet.");
  await click(/^Pause: Build a feature/);
  expect(api.pauseRun).toHaveBeenCalledWith("r1");
});

test("a run stops without a connection to its server, too", async () => {
  runHere({ server: "https://other.example.com/" });
  startWith({ server: null });
  render(<App />);
  await click("Dashboard");
  await click(/^Agent workflows/);
  await screen.findByText(/other\.example\.com/);
  expect(screen.queryByRole("button", { name: /^Show/ })).toBeNull();
  await click(/^Pause: Build a feature/);
  expect(api.pauseRun).toHaveBeenCalledWith("r1");
});

test("questions of runs on the server are counted on the dashboard and answered there", async () => {
  const question = {
    id: "q1",
    run_id: "s1",
    workflow_id: "w1",
    workflow: "Plan",
    project_id: "x1",
    project: "Portal",
    step: "a",
    round: 1,
    asked_at: DATE,
    kind: "permission",
    question: {
      title: "Tool call: project/create_board",
      input: { name: "Forms" },
      options: [{ optionId: "allow_once", name: "Allow", kind: "allow_once" }],
    },
  };
  routes["/api/v1/questions"] = { body: [question] };
  render(<App />);
  await click("Dashboard");
  expect((await screen.findByText("1 question for you")).closest("li")!.textContent).toContain("Agent workflows");
  await click(/^Agent workflows/);
  expect(await screen.findByText("Create the board “Forms”")).toBeTruthy();
  const allow = screen.getByRole("button", { name: "Allow" });
  await waitFor(() => expect(allow).toHaveProperty("disabled", false));
  await user.click(allow);
  const path = "/api/v1/questions/q1/answer";
  expect(api.requestServer).toHaveBeenCalledWith(SERVER, "POST", path, { option: "allow_once" });
});
