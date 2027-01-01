import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { forgetKept, type LocalRun, type OpenWorkflow } from "@uxmichael/persuader-projects";
import { useMemo } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import * as api from "./api";
import { App } from "./App";
import { Question } from "./ChatView";
import { NO_LIBRARY, type LibraryState } from "./library";
import { DEFAULTS, SettingsProvider, useSettingsState } from "./settings";
import { startWith } from "./testing";
import { forgetRuns, setHidden, WORKFLOW_TOOL, WorkflowSurroundings } from "./workflows";

vi.mock("./api", async (original) => {
  const real = await original<typeof api>();
  const mocked = Object.entries(real).map(([name, value]) => [
    name,
    typeof value === "function" ? vi.fn(async () => undefined) : value,
  ]);
  return Object.fromEntries(mocked);
});

const SERVER = "https://persuader.example.com/";
const user = userEvent.setup();
let tell: (news: api.RunNews) => void;

const WORKFLOW: OpenWorkflow = {
  id: "w1",
  name: "Build a feature",
  description: "",
  definition: { format: 1, start: { x: 0, y: 0 }, steps: [], lines: [], max_rounds: 3 },
  version: 7,
  updated_at: "2026-12-29T10:00:00Z",
  author: null,
  project: { id: "x1", name: "Online" },
  work: true,
};
const RUN: api.WorkflowRun = {
  id: "r1",
  server: SERVER,
  name: "Build a feature",
  workflow_id: "w1",
  workflow_version: 7,
  user_id: "1",
  user: "Ada",
  state: "running",
  task: "",
  started_at: "2026-12-29T10:00:00Z",
  updated_at: "2026-12-29T10:00:00Z",
  records: [],
};
const PREPARED: api.PreparedRun = { version: 7, problem: null, servers: [], models: [], changes_project: [] };
const ISSUES = { name: "issues", command: "npx", args: ["issue server", "--all"], env: ["ISSUE_TOKEN"] };

beforeEach(() => {
  vi.clearAllMocks();
  forgetRuns();
  forgetKept();
  vi.mocked(api.notify).mockResolvedValue();
  vi.mocked(api.watchRuns).mockImplementation(async (onNews) => void (tell = onNews));
  vi.mocked(api.prepareRun).mockResolvedValue(PREPARED);
  vi.mocked(api.startRun).mockResolvedValue("r1");
});
afterEach(cleanup);

const LIBRARY: LibraryState = {
  ...NO_LIBRARY,
  library: { path: "", sources: [{ id: "local", kind: "profile", name: "Local" } as never], error: null },
  models: { local: { models: [{ id: "local/qwen" } as never], problem: null } },
};

function Around({ children }: { children: React.ReactNode }) {
  const state = useSettingsState({
    path: "",
    error: null,
    settings: {
      ...DEFAULTS,
      server: SERVER,
      projects: ["/work/other", "/work/online"],
      workspaceProjects: { "/work/online": { server: SERVER, project: "x1", name: "Online" } },
    },
  });
  const around = useMemo(() => ({ server: SERVER, library: LIBRARY }), []);
  return (
    <SettingsProvider value={state}>
      <WorkflowSurroundings value={around}>{children}</WorkflowSurroundings>
    </SettingsProvider>
  );
}

const showStart = (onStarted = vi.fn()) => {
  render(<WORKFLOW_TOOL.StartForm workflow={WORKFLOW} onStarted={onStarted} />, { wrapper: Around });
  return onStarted;
};
const startButton = () => screen.findByRole<HTMLButtonElement>("button", { name: "Start" });

test("a run starts in the workspace of the project", async () => {
  const onStarted = showStart();
  await user.type(await screen.findByLabelText("What is it about?"), "Drafts");
  expect(screen.getByLabelText<HTMLSelectElement>("Workspace").value).toBe("/work/online");
  await user.click(screen.getByLabelText("Work in a separate Git worktree"));
  await user.click(await startButton());
  expect(api.startRun).toHaveBeenCalledWith({
    server: SERVER,
    workflow: "w1",
    version: 7,
    workspace: "/work/online",
    task: "Drafts",
    ownWorktree: true,
    replaced: [],
    allowed: [],
  });
  expect(onStarted).toHaveBeenCalledWith("r1");
});

test("what was entered is still there after looking at another page, until the run starts", async () => {
  showStart();
  await user.type(await screen.findByLabelText("What is it about?"), "Drafts");
  await user.click(screen.getByLabelText("Work in a separate Git worktree"));
  cleanup();
  showStart();
  const input = () => screen.findByLabelText<HTMLTextAreaElement>("What is it about?");
  expect((await input()).value).toBe("Drafts");
  expect(screen.getByLabelText<HTMLInputElement>("Work in a separate Git worktree").checked).toBe(true);
  await user.click(await startButton());
  cleanup();
  showStart();
  expect((await input()).value).toBe("");
});

test("while the window is hidden the system tells what matters, once", async () => {
  WORKFLOW_TOOL.watchRuns("w1", () => {});
  const activity = { text: "", tool: null, tools: [], permissions: [asks("create_board", {})], notes: [] };
  tell({ type: "run", run: RUN });
  tell({ type: "activity", run: "r1", step: "a", round: 1, activity });
  expect(api.notify).not.toHaveBeenCalled();
  setHidden(true);
  expect(api.notify).toHaveBeenLastCalledWith("persuader keeps working", expect.stringContaining("background"));
  tell({ type: "activity", run: "r1", step: "a", round: 1, activity });
  expect(api.notify).toHaveBeenCalledTimes(1);
  tell({ type: "activity", run: "r1", step: "b", round: 1, activity });
  expect(api.notify).toHaveBeenLastCalledWith("Build a feature", "An agent has a question for you.");
  tell({ type: "run", run: { ...RUN, state: "done" } });
  tell({ type: "run", run: { ...RUN, state: "done", updated_at: "later" } });
  expect(api.notify).toHaveBeenLastCalledWith("Build a feature", "The workflow is done.");
  expect(api.notify).toHaveBeenCalledTimes(3);
});

test("new MCP servers are shown and need a yes", async () => {
  vi.mocked(api.prepareRun).mockResolvedValue({
    ...PREPARED,
    servers: [
      { agent: "Reviewer", server: ISSUES, allowed: false, missing: ["ISSUE_TOKEN"] },
      { agent: "Reviewer", server: { name: "docs", url: "https://docs.example" }, allowed: true, missing: [] },
    ],
  });
  showStart();
  const start = await startButton();
  expect(start.disabled).toBe(true);
  expect(screen.getByText('npx "issue server" --all')).toBeTruthy();
  expect(screen.getByText("Gets these environment variables: ISSUE_TOKEN")).toBeTruthy();
  expect(screen.getByText("Not set: ISSUE_TOKEN")).toBeTruthy();
  expect(screen.queryByText("https://docs.example")).toBeNull();
  await user.click(screen.getByLabelText("I allow these MCP servers"));
  await user.click(start);
  expect(vi.mocked(api.startRun).mock.calls[0]![0].allowed).toEqual([ISSUES]);
});

test("a folder without Git is fine, and agents that change the project are named", async () => {
  vi.mocked(api.listWorktrees).mockResolvedValue({ worktrees: [], problem: "This is no Git repository." });
  vi.mocked(api.prepareRun).mockResolvedValue({ ...PREPARED, changes_project: ["Assistant", "Planner"] });
  showStart();
  expect(await screen.findByText("Assistant, Planner may change “Online” on the server")).toBeTruthy();
  expect(await screen.findByText(/work right in this folder/)).toBeTruthy();
  expect(screen.queryByRole("checkbox")).toBeNull();
  await user.click(await startButton());
  expect(vi.mocked(api.startRun).mock.calls[0]![0].ownWorktree).toBe(false);
});

const asks = (tool: string, input: unknown): api.Permission => ({
  id: 1,
  title: `Tool call: project/${tool}`,
  kind: "other",
  input: input as never,
  content: null,
  options: [
    { optionId: "allow_once", name: "Allow", kind: "allow_once" },
    { optionId: "reject_once", name: "Reject", kind: "reject_once" },
  ],
});

test("what an agent wants to create is listed", async () => {
  const items = [
    { title: "Sign in", description: "With a password\nor a key", milestone: "Beta" },
    { title: "Broken\u202elink", kind: "bug", lane: "ready", priority: "must", agent: "Claude" },
  ];
  render(<Question permission={asks("create_items", { board: "Web", items })} onDecide={vi.fn()} />);
  expect(screen.getByText("Create 2 work items on “Web”")).toBeTruthy();
  const [first, second] = within(screen.getByRole("list", { name: "What is created" })).getAllByRole("listitem");
  expect(first!.textContent).toContain("User storyBetaWith a password\nor a key");
  expect(second!.textContent).toContain("BugReadyMustFor Claude");
  expect(second!.textContent).not.toContain("\u202e");
  cleanup();

  const milestones = [{ name: "Beta", due: "2027-03-31" }, { name: "Launch" }];
  render(<Question permission={asks("create_milestones", { milestones })} onDecide={vi.fn()} />);
  expect(screen.getByText("Create 2 milestones")).toBeTruthy();
  expect(screen.getByRole("list").textContent).toContain("Beta2027-03-31LaunchNo date");
  cleanup();
  render(<Question permission={asks("create_board", { name: "Web" })} onDecide={vi.fn()} />);
  expect(screen.getByText("Create the board “Web”")).toBeTruthy();
});

test.each([
  { board: "Web", items: [{ title: "One", hidden: "x" }] },
  { board: "Web", items: [{ title: "One" }], more: 1 },
  { board: "Web", items: [{ title: "One", kind: "wish" }] },
  { board: "Web", items: [{ title: "One", priority: "high" }] },
  { board: "Web", items: '[{"title":"One"}]' },
])("what has another form is shown as it is: %j", (input) => {
  render(<Question permission={asks("create_items", input)} onDecide={vi.fn()} />);
  expect(screen.queryByRole("list")).toBeNull();
  expect(screen.getByText(/One/).textContent).toContain("items");
});

test("models that the user does not have are named and replaced", async () => {
  vi.mocked(api.prepareRun).mockResolvedValue({ ...PREPARED, models: ["local/qwen", "cloud/big"] });
  showStart();
  expect(await screen.findByText("This model is not in your library: cloud/big")).toBeTruthy();
  await user.click(await startButton());
  expect(vi.mocked(api.startRun).mock.calls[0]![0].replaced).toEqual(["cloud/big"]);
});

test("what cannot start says why", async () => {
  vi.mocked(api.prepareRun).mockRejectedValueOnce("the server is not reachable");
  showStart();
  await screen.findByText("the server is not reachable");
  vi.mocked(api.prepareRun).mockResolvedValue({ ...PREPARED, version: 8 });
  await user.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByText("The workflow was changed meanwhile.")).toBeTruthy();
  cleanup();
  vi.mocked(api.prepareRun).mockResolvedValue({ ...PREPARED, problem: "an agent is missing" });
  showStart();
  expect(await screen.findByText("an agent is missing")).toBeTruthy();
  cleanup();
  vi.mocked(api.prepareRun).mockResolvedValue(PREPARED);
  vi.mocked(api.startRun).mockRejectedValue("not a Git repository");
  const onStarted = showStart();
  await user.click(await startButton());
  expect(await screen.findByText("not a Git repository")).toBeTruthy();
  expect(onStarted).not.toHaveBeenCalled();
});

test("only the runs of the workflow are told, and only when they change", () => {
  const heard: LocalRun[][] = [];
  const stop = WORKFLOW_TOOL.watchRuns("w1", (runs) => heard.push(runs));
  tell({ type: "run", run: RUN });
  tell({ type: "run", run: { ...RUN, id: "r2", workflow_id: "w2" } });
  tell({ type: "activity", run: "r1", step: "a", round: 1, activity: { text: "", tool: null, tools: [], permissions: [], notes: [] } });
  tell({ type: "run", run: { ...RUN, state: "done" } });
  expect(heard.map((runs) => runs.map(({ state }) => state))).toEqual([[], ["running"], ["done"]]);
  stop();
  tell({ type: "run", run: RUN });
  expect(heard.length).toBe(3);
});

test("the pages hear which steps ask the user", () => {
  const heard: (readonly string[] | undefined)[] = [];
  const stop = WORKFLOW_TOOL.watchRuns("w1", ([run]) => run && heard.push(run.asks));
  const ask = (permissions: api.Permission[]) =>
    tell({ type: "activity", run: "r1", step: "code", round: 1, activity: { text: "", tool: null, tools: [], permissions, notes: [] } });
  tell({ type: "run", run: RUN });
  ask([permission]);
  ask([permission]);
  ask([]);
  expect(heard).toEqual([undefined, ["code"], undefined]);
  stop();
});

const permission: api.Permission = {
  id: 4,
  title: "Run command",
  input: { command: "cargo test" },
  kind: "execute",
  rule: { allow_commands: ["cargo test"] },
  options: [
    { optionId: "allow_once", name: "Allow", kind: "allow_once" },
    { optionId: "reject_once", name: "Reject", kind: "reject_once" },
  ],
};

test("the agent of a step asks the user", async () => {
  render(<WORKFLOW_TOOL.Activity run="r1" step="code" round={2} />, { wrapper: Around });
  act(() =>
    tell({
      type: "activity",
      run: "r1",
      step: "code",
      round: 2,
      activity: { text: "I test it.", tool: "cargo test", tools: ["read_file src/lib.rs", "cargo test"], permissions: [permission], notes: [] },
    }),
  );
  expect(screen.getByText("At work: cargo test")).toBeTruthy();
  expect(screen.getByText("I test it.")).toBeTruthy();
  const allow = screen.getByRole<HTMLButtonElement>("button", { name: /Allow/ });
  // It takes a moment, so that nobody clicks without having read it.
  await waitFor(() => expect(allow.disabled).toBe(false));
  await user.click(allow);
  expect(api.answerRun).toHaveBeenCalledWith("r1", "code", 2, 4, "allow_once");
});

test("the agent of a step asks with a form", async () => {
  vi.mocked(api.fillRun).mockResolvedValue();
  render(<WORKFLOW_TOOL.Activity run="r1" step="code" round={2} />, { wrapper: Around });
  const form: api.AgentQuestion = {
    id: 6,
    agent: "tester",
    form: { title: "How?", parts: [{ component: "CheckBox", id: "fast", label: "Only the fast tests" }] },
  };
  act(() =>
    tell({ type: "activity", run: "r1", step: "code", round: 2, activity: { text: "", tool: null, tools: [], permissions: [form], notes: [] } }),
  );
  expect(screen.getByRole("heading", { name: "tester: How?" })).toBeTruthy();
  await user.click(screen.getByRole("checkbox", { name: "Only the fast tests" }));
  const send = screen.getByRole("button", { name: "Send answer" });
  await waitFor(() => expect(send).toHaveProperty("disabled", false));
  await user.click(send);
  expect(api.fillRun).toHaveBeenCalledWith("r1", "code", 2, 6, { fast: true });
});

test("the user writes to the agent of a step", async () => {
  vi.mocked(api.writeRun).mockResolvedValue();
  const page = render(<WORKFLOW_TOOL.Activity run="r1" step="code" round={2} />, { wrapper: Around });
  const now = (notes: api.RunActivity["notes"]) =>
    act(() => tell({ type: "activity", run: "r1", step: "code", round: 2, activity: { text: "", tool: null, tools: [], permissions: [], notes } }));
  now([]);
  const field = () => screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Write to the agent" });
  await user.type(field(), "Use tabs{Shift>}{Enter}{/Shift}please");
  page.unmount();
  render(<WORKFLOW_TOOL.Activity run="r1" step="code" round={2} />, { wrapper: Around });
  await user.type(field(), "{Enter}");
  expect(api.writeRun).toHaveBeenLastCalledWith("r1", "code", 2, "Use tabs\nplease", false);
  await waitFor(() => expect(field().value).toBe(""));
  now([{ text: "Use tabs", read: true }, { text: "And test it", read: false }]);
  expect(screen.getByText("Delivered")).toBeTruthy();
  expect(screen.getByText("Waits for the end of the answer")).toBeTruthy();

  vi.mocked(api.writeRun).mockRejectedValue("the agent is done");
  await user.type(field(), "Stop");
  await user.click(screen.getByRole("button", { name: "Interrupt and send" }));
  expect(api.writeRun).toHaveBeenLastCalledWith("r1", "code", 2, "Stop", true);
  expect(await screen.findByText("the agent is done")).toBeTruthy();
  expect(field().value).toBe("Stop");
});

test("a run that needs the user is one click away from everywhere", async () => {
  startWith({ server: SERVER });
  vi.mocked(api.guardClose).mockResolvedValue(() => {});
  vi.mocked(api.listExtensions).mockResolvedValue({ installed: [], problems: [], catalog: [], sources: {} });
  vi.mocked(api.loadConfig).mockResolvedValue({ layers: [], repository: null, environment: [] });
  vi.mocked(api.connectLive).mockReturnValue(() => ({ send: () => {}, close: () => {} }));
  vi.mocked(api.requestServer).mockResolvedValue({ status: 404, body: { error: "not_found" } });
  render(<App />);
  await screen.findByRole("navigation", { name: "Main" });
  act(() => tell({ type: "run", run: RUN }));
  expect(screen.queryByRole("button", { name: "Check workflow" })).toBeNull();
  const record = { step: "ok", round: 1, name: "OK?", state: "waiting" as const, started_at: 1 };
  act(() => tell({ type: "run", run: { ...RUN, state: "waiting", records: [record] } }));
  await user.click(screen.getByRole("button", { name: "Check workflow" }));
  expect(screen.queryByRole("button", { name: "Check workflow" })).toBeNull();
  expect(within(screen.getByRole("main")).getByText("persuader.example.com")).toBeTruthy();
});
