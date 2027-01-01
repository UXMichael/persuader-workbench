import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import * as api from "./api";
import { App } from "./App";
import { startWith } from "./testing";

vi.mock("./api", async (original) => {
  const real = await original<typeof api>();
  const mocked = Object.entries(real).map(([name, value]) => [
    name,
    typeof value === "function" ? vi.fn(async () => undefined) : value,
  ]);
  return Object.fromEntries(mocked);
});

const user = userEvent.setup();
const go = async (name: string | RegExp) => user.click(await screen.findByRole("button", { name }));
const workspace = async (name: string) => within(await screen.findByRole("listitem", { name }));

const board = (id: string, team: string | null, more: Partial<api.Board> = {}): api.Board => ({
  id,
  name: id,
  team,
  active: false,
  problem: null,
  separate: true,
  worktree: null,
  revision: 1,
  items: [],
  hasWork: false,
  waiting: [],
  ...more,
});
/** By project, instead of the files of the Rust side. */
let boards: Record<string, api.Board[]>;
/** The teams in the config of a project. */
const TEAMS: Record<string, string[]> = { "/w/shop": ["web"], "/w/api": ["server", "db"] };

beforeEach(() => {
  vi.clearAllMocks();
  startWith({ project: "/w/shop", projects: ["/w/shop", "/w/api"] });
  boards = { "/w/shop": [board("Web", "web")], "/w/api": [board("Server", "server")] };
  vi.mocked(api.guardClose).mockResolvedValue(() => {});
  vi.mocked(api.confirmStop).mockResolvedValue(true);
  vi.mocked(api.listExtensions).mockResolvedValue({ installed: [], problems: [], catalog: [], sources: {} });
  vi.mocked(api.listWorktrees).mockResolvedValue({ worktrees: [], problem: null });
  vi.mocked(api.listSessions).mockResolvedValue([]);
  vi.mocked(api.loadConfig).mockImplementation(async (folder) => {
    const team = { lead: { prompt: "x" }, agents: { coder: { prompt: "y" } } };
    const teams = Object.fromEntries((TEAMS[folder ?? ""] ?? []).map((name) => [name, team]));
    return {
      layers: [{ id: "project", path: `${folder}/c.json`, exists: true, values: { teams }, error: null }],
      repository: null,
      environment: [],
    };
  });
  vi.mocked(api.listBoards).mockImplementation(async (path) => ({ boards: boards[path] ?? [], problems: [] }));
  vi.mocked(api.createBoard).mockImplementation(async (path, name, team, separate) => {
    const created = board(name, team, { separate });
    boards[path] = [...(boards[path] ?? []), created];
    return created;
  });
  vi.mocked(api.moveBoard).mockImplementation(async (from, id, to, team, separate) => {
    const old = boards[from]!.find((board) => board.id === id)!;
    boards[from] = boards[from]!.filter((board) => board !== old);
    const next = { ...old, team, separate, revision: old.revision + 1 };
    boards[to] = [...(boards[to] ?? []), next];
    return next;
  });
});
afterEach(cleanup);

async function open() {
  render(<App />);
  await go("Workspaces");
}

test("lists the workspaces with their boards; a board opens its workspace next to the other", async () => {
  await open();
  expect((await workspace("shop")).getByText("In front")).toBeTruthy();
  const closed = await workspace("api");
  expect(closed.getByText("Closed")).toBeTruthy();
  await user.click(await closed.findByRole("button", { name: "Server" }));
  expect(await screen.findByRole("button", { name: "Change workspace: api" })).toBeTruthy();
  // The project in front is still the same.
  expect(api.changeSettings).toHaveBeenLastCalledWith({ kind: "openProject", path: "/w/shop" });
  expect(document.querySelector(".project-path")!.textContent).toBe("/w/shop");
  await go("Workspaces");
  expect((await workspace("api")).getByText("Open")).toBeTruthy();
});

test("adds a workspace, and removing one only takes it off the list", async () => {
  await open();
  vi.mocked(api.chooseFolder).mockResolvedValue("/w/site");
  await go("Add workspace");
  expect((await workspace("site")).getByText("No board on this computer yet")).toBeTruthy();
  await go("Remove site");
  await waitFor(() => expect(screen.queryByRole("listitem", { name: "site" })).toBeNull());
  await go("Remove api");
  await waitFor(() => expect(screen.queryByRole("listitem", { name: "api" })).toBeNull());
  // The last one, too: the page works without a project.
  await go("Remove shop");
  expect(await screen.findByText(/^No workspace yet/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Add workspace" }).className).toContain("g-btn--xl");
  expect(api.deleteBoard).not.toHaveBeenCalled();
});

test("a workspace gets more folders, and its running agent has to start again for them", async () => {
  vi.mocked(api.startAgent).mockResolvedValue({
    version: "9.0.0",
    modes: { availableModes: [], currentModeId: "code" },
    model: null,
    options: [],
    files: false,
    undo: false,
    memory: false,
    docs: false,
    team: false,
    sessions: false,
    sessionId: "1",
  });
  render(<App />);
  await go("Start agent");
  await screen.findByText("ready");
  await go("Workspaces");
  const shop = await workspace("shop");
  vi.mocked(api.chooseMoreFolder).mockResolvedValue("/w/glut");
  await go("Add a folder to shop");
  const folders = within(await shop.findByRole("list", { name: "More folders of shop" }));
  expect(folders.getByText("/w/glut")).toBeTruthy();
  expect((await workspace("api")).queryByText("/w/glut")).toBeNull();

  await go("Chat");
  await go("Restart agent");
  expect(api.startAgent).toHaveBeenLastCalledWith(expect.anything(), "/w/shop", "/w/shop", null, expect.anything(), null);
  await waitFor(() => expect(screen.queryByRole("button", { name: "Restart agent" })).toBeNull());

  // The bar leads back to them.
  await go("1 more folder");
  await go("Remove glut from shop");
  await waitFor(() => expect(screen.queryByText("/w/glut")).toBeNull());
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Add a folder to shop" }));
  expect(api.changeSettings).toHaveBeenLastCalledWith({
    kind: "workspaceFolder",
    path: "/w/shop",
    folder: "/w/glut",
    on: false,
  });
});

test("a new board can belong to a workspace that is not open, with an AI Team of it", async () => {
  await open();
  await go("New board for api");
  await user.type(await screen.findByLabelText("Name"), "Data");
  expect(screen.getByLabelText<HTMLSelectElement>("Workspace").value).toBe("/w/api");
  const team = within(screen.getByRole("dialog")).getByLabelText<HTMLSelectElement>("AI Team");
  await waitFor(() => expect([...team.options].map(({ value }) => value)).toEqual(["", "server", "db"]));
  await user.selectOptions(team, "db");
  await go("Create board");
  expect(api.createBoard).toHaveBeenCalledWith("/w/api", "Data", "db", true);
  expect(await screen.findByRole("button", { name: "Change workspace: api" })).toBeTruthy();
});

test("a board moves to another workspace and gets a team of it", async () => {
  await open();
  await user.click(await (await workspace("shop")).findByRole("button", { name: "Web" }));
  await go("Change workspace: shop");
  await user.selectOptions(screen.getByLabelText("Workspace"), "/w/api");
  const drawer = within(screen.getByRole("dialog"));
  await waitFor(() => expect(drawer.getByLabelText<HTMLSelectElement>("AI Team").value).toBe("server"));
  await go("Move board");
  expect(api.moveBoard).toHaveBeenCalledWith("/w/shop", "Web", "/w/api", "server", true);
  expect(await screen.findByRole("button", { name: "Change workspace: api" })).toBeTruthy();
  await go("Workspaces");
  expect((await workspace("shop")).getByText("No board on this computer yet")).toBeTruthy();
});

const SERVER = "https://persuader.example.com/";
const PROJECTS = [
  { id: "x1", name: "Portal", parent: { id: "f1", name: "Services", kind: "portfolio", open: true } },
  { id: "x2", name: "Intranet", parent: null },
];
const shop = { project: "/w/shop", projects: ["/w/shop", "/w/api"] };
const answer = (status: number, body: unknown) => vi.mocked(api.requestServer).mockResolvedValue({ status, body });

test("a workspace is assigned to a project of the server, and released", async () => {
  startWith({ ...shop, server: SERVER });
  answer(200, PROJECTS);
  await open();
  expect((await workspace("shop")).getByText("Assigned to no project")).toBeTruthy();
  await go("Assign a project to shop");
  await user.click(await screen.findByRole("combobox", { name: "Choose a project" }));
  await user.click(await screen.findByRole("option", { name: /Portal/ }));
  await go("Assign");
  expect(api.changeSettings).toHaveBeenLastCalledWith({
    kind: "assignProject",
    path: "/w/shop",
    project: { server: SERVER, project: "x1", name: "Portal" },
  });
  const link = await (await workspace("shop")).findByRole("button", { name: "Open the project Portal" });
  expect(link.textContent).toBe("Portal in Services");
  // The bar with the areas of the workspace names it, too.
  expect(screen.getByRole("button", { name: "Open the project Portal on the server" })).toBeTruthy();
  await go("Change the project of shop");
  await go("Remove assignment");
  expect(await (await workspace("shop")).findByText("Assigned to no project")).toBeTruthy();
});

test("a workspace is assigned to boards of its project, and released", async () => {
  const project = { server: SERVER, project: "x1", name: "Portal" };
  startWith({ ...shop, server: SERVER, workspaceProjects: { "/w/shop": project } });
  const boards = [{ id: "b1", name: "Forms" }, { id: "b2", name: "Operations" }];
  answer(200, [{ ...PROJECTS[0], boards }, { ...PROJECTS[1], boards: [{ id: "b3", name: "Foreign" }] }]);
  await open();
  const entry = await workspace("shop");
  expect(entry.getByText("Assigned to no board")).toBeTruthy();
  // Without a project there are no boards to choose from.
  expect((await workspace("api")).queryByText("Assigned to no board")).toBeNull();
  const choice = await entry.findByRole<HTMLSelectElement>("combobox", { name: "Assign shop to a board" });
  expect([...choice.options].map(({ value }) => value)).toEqual(["choose", "b1", "b2"]);
  await user.selectOptions(choice, "b1");
  expect(api.changeSettings).toHaveBeenLastCalledWith({
    kind: "assignBoard",
    path: "/w/shop",
    project,
    board: { board: "b1", name: "Forms" },
    on: true,
  });
  await user.selectOptions(choice, "b2");
  expect(await entry.findByRole("button", { name: "Open the board Operations" })).toBeTruthy();
  // There is nothing left to choose.
  expect(entry.queryByRole("combobox", { name: "Assign shop to a board" })).toBeNull();
  await user.click(entry.getByRole("button", { name: "Remove shop from the board Forms" }));
  await waitFor(() => expect(entry.queryByRole("button", { name: "Open the board Forms" })).toBeNull());
  expect(entry.getByRole("button", { name: "Open the board Operations" })).toBeTruthy();
  // It can be chosen again.
  expect(entry.getByRole("option", { name: "Forms" })).toBeTruthy();
});

test("boards of a workspace stay readable and can be released when the server does not answer", async () => {
  startWith({
    ...shop,
    server: SERVER,
    workspaceProjects: { "/w/shop": { server: SERVER, project: "x1", name: "Portal" } },
    workspaceBoards: { "/w/shop": [{ board: "b1", name: "Forms" }] },
  });
  vi.mocked(api.requestServer).mockRejectedValue("timeout");
  await open();
  const entry = await workspace("shop");
  expect(entry.getByText("Forms")).toBeTruthy();
  expect(entry.queryByRole("button", { name: "Open the board Forms" })).toBeNull();
  await user.click(entry.getByRole("button", { name: "Remove shop from the board Forms" }));
  expect(await entry.findByText("Assigned to no board")).toBeTruthy();
});

test("an assignment stays readable when the project cannot be found or is on another server", async () => {
  startWith({
    ...shop,
    server: SERVER,
    workspaceProjects: {
      "/w/shop": { server: SERVER, project: "gone", name: "Old portal" },
      "/w/api": { server: "https://other.example.com/", project: "x1", name: "Interface" },
    },
  });
  answer(200, PROJECTS);
  await open();
  const entry = await workspace("shop");
  expect(await entry.findByText("Not found on the server")).toBeTruthy();
  expect(entry.getByText("Old portal")).toBeTruthy();
  const other = await workspace("api");
  expect(other.getByText("Interface")).toBeTruthy();
  expect(other.getByText("At other.example.com")).toBeTruthy();
});

test("without a server the choice of a project leads to the sign-in", async () => {
  vi.mocked(api.listServers).mockResolvedValue([]);
  await open();
  await go("Assign a project to shop");
  await screen.findByText(/^Projects are kept on a persuader-server/);
  expect(api.requestServer).not.toHaveBeenCalled();
  await go("Connect to a server");
  expect(await screen.findByLabelText("Address of the server")).toBeTruthy();
});
