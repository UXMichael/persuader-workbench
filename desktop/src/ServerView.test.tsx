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
const click = async (name: string) => user.click(await screen.findByRole("button", { name }));
/** The dashboard leads there. */
const open = async (area: "Portfolios" | "Projects") => {
  await click("Dashboard");
  await click(area);
};
const SERVER = "https://persuader.example.com/";
/** The answers of the server by method and path. */
let routes: Record<string, { status?: number; body?: unknown }>;

beforeEach(() => {
  vi.clearAllMocks();
  startWith({ server: SERVER });
  vi.mocked(api.guardClose).mockResolvedValue(() => {});
  vi.mocked(api.listExtensions).mockResolvedValue({ installed: [], problems: [], catalog: [], sources: {} });
  vi.mocked(api.loadConfig).mockResolvedValue({ layers: [], repository: null, environment: [] });
  vi.mocked(api.listServers).mockResolvedValue([[SERVER, true]]);
  vi.mocked(api.connectLive).mockReturnValue(() => ({ send: () => {}, close: () => {} }));
  routes = {
    "GET /api/v1/me": { body: { id: "1", name: "Ada", role: "user", state: "active" } },
    "GET /api/v1/units": {
      body: {
        organisation: { roles: [], assign: [] },
        create_portfolio: false,
        create_programme: false,
        create_programme_in: [],
        create_project_in: [],
        units: [],
      },
    },
    "GET /api/v1/projects": { body: [] },
    "GET /api/v1/teams": { body: [] },
    "DELETE /api/v1/session": { status: 204, body: null },
  };
  vi.mocked(api.requestServer).mockImplementation(async (_, method, path) => ({
    status: 200,
    body: null,
    ...(routes[`${method} ${path}`] ?? { status: 404, body: { error: "not_found" } }),
  }));
});
afterEach(cleanup);

test("after the sign-in in the browser the portfolios of the server are there", async () => {
  startWith({ server: null });
  vi.mocked(api.connectServer).mockResolvedValue(SERVER);
  vi.mocked(api.listServers).mockResolvedValue([]);
  render(<App />);
  await open("Portfolios");
  expect(api.requestServer).not.toHaveBeenCalled();
  await user.type(await screen.findByLabelText("Address of the server"), "persuader.example.com");
  await click("Connect");
  expect(api.connectServer).toHaveBeenCalledWith("persuader.example.com");
  expect(await screen.findByText("There are no portfolios yet.")).toBeTruthy();
  expect(api.changeSettings).toHaveBeenLastCalledWith({ kind: "server", url: SERVER });
  expect(screen.getByText("Ada at persuader.example.com")).toBeTruthy();
});

test("a guide has the extension and the text with which Claude Desktop finds the boards", async () => {
  vi.mocked(api.mcpEntry).mockResolvedValue('{ "mcpServers": {} }');
  vi.mocked(api.saveMcpExtension).mockResolvedValueOnce(false).mockRejectedValueOnce("no space").mockResolvedValue(true);
  render(<App />);
  await open("Portfolios");
  await click("Connect Claude Desktop");
  const guide = within(await screen.findByRole("dialog", { name: "Connect Claude Desktop with the boards" }));
  const save = async () => user.click(await guide.findByRole("button", { name: "Save extension" }));
  await save();
  expect(api.saveMcpExtension).toHaveBeenCalledWith(SERVER);
  await save();
  expect(await guide.findByText("no space")).toBeTruthy();
  await save();
  expect(await guide.findByRole("button", { name: "Saved" })).toBeTruthy();
  expect(guide.queryByText("no space")).toBeNull();
  await user.click(await guide.findByText("Without the extension"));
  expect(guide.getByText('{ "mcpServers": {} }')).toBeTruthy();
  expect(api.mcpEntry).toHaveBeenCalledWith(SERVER);
  await user.click(guide.getByRole("button", { name: "Copy text" }));
  expect(await navigator.clipboard.readText()).toBe('{ "mcpServers": {} }');
});

test("a sign-in can be cancelled, and a failed one says why", async () => {
  startWith({ server: null });
  let fail = (_: string) => {};
  vi.mocked(api.connectServer).mockImplementation(() => new Promise((_, reject) => (fail = reject)));
  render(<App />);
  await open("Portfolios");
  await click("Sign in at persuader.example.com again");
  await click("Cancel");
  expect(api.cancelConnect).toHaveBeenCalled();
  fail("cancelled");
  await click("Sign in at persuader.example.com again");
  expect(screen.queryByRole("alert")).toBeNull();
  await screen.findByText("Continue in your browser");
  fail("could not reach the server");
  expect(await screen.findByText("could not reach the server")).toBeTruthy();
});

test("the dashboard leads to portfolios and projects, the top bar to the teams", async () => {
  render(<App />);
  await open("Portfolios");
  await screen.findByText("There are no portfolios yet.");
  const bar = within(screen.getByRole("navigation", { name: "Main" }));
  expect(bar.getAllByRole("button").map(({ textContent }) => textContent)).toEqual([
    "Dashboard",
    "Workspaces",
    "Teams",
    "Settings",
    "Models",
    "Extensions",
    "Usage",
  ]);
  const current = () => bar.getByRole("button", { current: "page" }).textContent;
  expect(current()).toBe("Dashboard");
  await open("Projects");
  await screen.findByText("There are no projects yet.");
  expect(current()).toBe("Dashboard");
  await click("Teams");
  expect(current()).toBe("Teams");
});

test("the button for another workspace says whether one is open", async () => {
  render(<App />);
  vi.mocked(api.chooseFolder).mockResolvedValue("/w/shop");
  await click("Open workspace");
  expect(await screen.findByRole("button", { name: "Switch workspace" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Open workspace" })).toBeNull();
});

test("who signs out is forgotten on the server and here, but the server stays known", async () => {
  render(<App />);
  await open("Portfolios");
  await click("Sign out");
  await screen.findByLabelText("Address of the server");
  expect(api.requestServer).toHaveBeenCalledWith(SERVER, "DELETE", "/api/v1/session", undefined);
  expect(api.forgetToken).toHaveBeenCalledWith(SERVER);
  expect(api.removeServer).not.toHaveBeenCalled();
  expect(await screen.findByRole("listitem", { name: "persuader.example.com" })).toBeTruthy();
});

test("the server that is shown can be removed, also when it does not answer", async () => {
  vi.mocked(api.requestServer).mockRejectedValue("timeout");
  startWith({
    server: SERVER,
    projects: ["/w/shop"],
    workspaceProjects: { "/w/shop": { server: SERVER, project: "x1", name: "Portal" } },
  });
  render(<App />);
  await open("Portfolios");
  await screen.findByText("The server cannot be reached.");

  vi.mocked(api.confirmRemoveServer).mockResolvedValueOnce(false);
  await click("Remove server");
  expect(api.confirmRemoveServer).toHaveBeenCalledWith("persuader.example.com", 1);
  expect(api.removeServer).not.toHaveBeenCalled();

  vi.mocked(api.confirmRemoveServer).mockResolvedValue(true);
  vi.mocked(api.removeServer).mockRejectedValueOnce("the file is read-only");
  await click("Remove server");
  await screen.findByText("the file is read-only");

  vi.mocked(api.listServers).mockResolvedValue([]);
  await click("Remove server");
  await screen.findByLabelText("Address of the server");
  expect(api.removeServer).toHaveBeenLastCalledWith(SERVER);
  expect(api.changeSettings).toHaveBeenCalledWith({ kind: "removeServer", url: SERVER });
  expect(screen.queryByRole("list", { name: "Known servers" })).toBeNull();
});

test("a server is removed from the list of known ones", async () => {
  startWith({ server: null });
  const other = "https://other.example.com/";
  vi.mocked(api.listServers).mockResolvedValueOnce([[SERVER, true], [other, false]]);
  vi.mocked(api.confirmRemoveServer).mockResolvedValue(true);
  render(<App />);
  await open("Portfolios");
  await click("Remove other.example.com");
  await waitFor(() => expect(screen.queryByRole("listitem", { name: "other.example.com" })).toBeNull());
  expect(api.removeServer).toHaveBeenCalledWith(other);
  expect(screen.getByRole("listitem", { name: "persuader.example.com" })).toBeTruthy();
});

test("an ended session leads to the sign-in, a server that is away can be asked again", async () => {
  const answer = vi.mocked(api.requestServer).getMockImplementation()!;
  vi.mocked(api.requestServer).mockRejectedValue("timeout");
  routes["GET /api/v1/me"] = { status: 401, body: { error: "sign_in_required" } };
  render(<App />);
  await click("Teams");
  await screen.findByText("The server cannot be reached.");
  expect(screen.getByRole("button", { name: "persuader.example.com cannot be reached" })).toBeTruthy();
  vi.mocked(api.requestServer).mockImplementation(answer);
  await click("Try again");
  await screen.findByText("Your session has ended.");
  await click("Sign in again");
  await waitFor(() => expect(screen.getByLabelText("Address of the server")).toBeTruthy());
});

test("an account that waits sees no pages", async () => {
  routes["GET /api/v1/me"] = { body: { id: "1", name: "Ada", role: "user", state: "pending" } };
  render(<App />);
  await click("Teams");
  expect(await screen.findByText("An administrator has to activate your account.")).toBeTruthy();
  expect(new Set(vi.mocked(api.requestServer).mock.calls.map(([, , path]) => path))).toEqual(new Set(["/api/v1/me"]));
});

test("the page of a project shows its workspaces on this computer and takes more", async () => {
  startWith({
    server: SERVER,
    projects: ["/w/shop", "/w/api", "/w/site"],
    workspaceProjects: {
      "/w/shop": { server: SERVER, project: "x1", name: "Portal" },
      "/w/site": { server: "https://other.example.com/", project: "x1", name: "Site" },
    },
  });
  const project = {
    id: "x1", name: "Portal", kind: "project", description: "", version: 1, updated_at: "", teams: [], boards: [],
    parent_id: null, parent: null, status: "running", phase: "planning", priority: null, manage: false, can_delete: false,
  };
  routes["GET /api/v1/projects"] = { body: [project] };
  routes["GET /api/v1/projects/x1"] = { body: project };
  routes["GET /api/v1/units/x1"] = { body: { ...project, roles: [], assign: [], steps: [], documents: [] } };
  render(<App />);
  await open("Projects");
  await click("Portal");
  const list = within(await screen.findByRole("list", { name: "Workspaces on this computer" }));
  expect(list.getAllByRole("listitem").map((entry) => entry.querySelector("strong")!.textContent)).toEqual(["shop"]);
  // Those of other projects are not offered.
  const choice = screen.getByRole<HTMLSelectElement>("combobox", { name: "Assign workspace" });
  expect([...choice.options].map(({ value }) => value)).toEqual(["choose", "/w/api", ""]);
  await user.selectOptions(choice, "/w/api");
  expect(await list.findByRole("listitem", { name: "api" })).toBeTruthy();
  expect(api.changeSettings).toHaveBeenLastCalledWith({
    kind: "assignProject",
    path: "/w/api",
    project: { server: SERVER, project: "x1", name: "Portal" },
  });
  // A folder the app does not know yet opens as a workspace.
  vi.mocked(api.chooseFolder).mockResolvedValue("/w/new");
  await user.selectOptions(choice, "");
  expect(await list.findByRole("listitem", { name: "new" })).toBeTruthy();
  expect(api.changeSettings).toHaveBeenCalledWith({ kind: "openProject", path: "/w/new" });
  await click("Remove the assignment of shop");
  await waitFor(() => expect(list.queryByRole("listitem", { name: "shop" })).toBeNull());
});

test("the page of a board takes several workspaces and releases them", async () => {
  const portal = { server: SERVER, project: "x1", name: "Portal" };
  startWith({
    server: SERVER,
    projects: ["/w/web", "/w/api", "/w/site"],
    workspaceProjects: { "/w/web": portal, "/w/site": { ...portal, project: "x2", name: "Site" } },
  });
  const board = { id: "b1", project_id: "x1", name: "Forms", team_id: null, version: 1, revision: 1, open: 0, done: 0 };
  const project = {
    id: "x1", name: "Portal", kind: "project", description: "", version: 1, updated_at: "", teams: [], boards: [board],
    parent_id: null, parent: null, status: "running", phase: "planning", priority: null, manage: false, can_delete: false,
  };
  routes["GET /api/v1/projects"] = { body: [project] };
  routes["GET /api/v1/projects/x1"] = { body: project };
  routes["GET /api/v1/units/x1"] = { body: { ...project, roles: [], assign: [], steps: [], documents: [] } };
  routes["GET /api/v1/boards/b1"] = {
    body: { ...board, project: { id: "x1", name: "Portal" }, teams: [], roles: [], items: [], manage: false, work: true },
  };
  render(<App />);
  await open("Projects");
  await click("Portal");
  await click("Forms");
  const choice = await screen.findByRole<HTMLSelectElement>("combobox", { name: "Assign workspace" });
  // Those of other projects are not offered.
  expect([...choice.options].map(({ value }) => value)).toEqual(["choose", "/w/web", "/w/api", ""]);
  await user.selectOptions(choice, "/w/web");
  await user.selectOptions(choice, "/w/api");
  const list = within(await screen.findByRole("list", { name: "Workspaces on this computer" }));
  await waitFor(() => expect(list.getAllByRole("listitem").map(({ textContent }) => textContent)).toEqual(["web", "api"]));
  await click("Remove web from the board Forms");
  await waitFor(() => expect(list.getAllByRole("listitem")).toHaveLength(1));
  // It belongs to the project of the board, too, whose page names the board.
  await click("Portal");
  const entry = within(await screen.findByRole("listitem", { name: "api" }));
  expect(entry.getByText("Boards: Forms")).toBeTruthy();
});
