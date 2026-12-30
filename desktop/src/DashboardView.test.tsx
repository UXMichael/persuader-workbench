import { cleanup, render, screen, within } from "@testing-library/react";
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
/** The answers of the server by path. */
let routes: Record<string, { status?: number; body?: unknown }>;

beforeEach(() => {
  vi.clearAllMocks();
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

test("the icons count the user's work, and ToDo leads to a work item on its board", async () => {
  render(<App />);
  await click("Dashboard");
  expect((await screen.findByText("1 open")).closest("button")!.textContent).toContain("ToDo");
  expect((await screen.findByText("1 board")).closest("button")!.textContent).toContain("My Team");
  await click(/^ToDo/);
  const window = within(screen.getByRole("region", { name: "ToDo" }));
  await user.click(await window.findByRole("button", { name: "Upload a file" }));
  expect(window.queryByText("Not mine")).toBeNull();
  // The page "Projects" shows the board with the item.
  expect(await screen.findByRole("dialog", { name: "Upload a file" })).toBeTruthy();
  await click("Dashboard");
  expect(await screen.findByRole("region", { name: "ToDo" })).toBeTruthy();
  await click("Close");
  expect(await screen.findByRole("button", { name: /^My Team/ })).toBeTruthy();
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
  await click("Schließen");
  expect(await screen.findByRole("button", { name: /^ToDo/ })).toBeTruthy();
});
