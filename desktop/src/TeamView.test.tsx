import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import * as api from "./api";
import { App } from "./App";
import { startWith } from "./testing";

vi.mock("./api", async (original) => {
  const real = await original<typeof api>();
  const mocked = Object.keys(real).map((name) => [name, vi.fn(async () => undefined)]);
  return { ...real, ...Object.fromEntries(mocked) };
});

const user = userEvent.setup();
const ANY = expect.any(String);

const wiki: api.McpServer = {
  name: "wiki",
  own: false,
  connected: true,
  tools: [{ name: "search_pages", description: "Searches the wiki.\nIn every language." }],
};
const agent = (name: string, more: Partial<api.TeamAgent> = {}): api.TeamAgent => ({
  name,
  id: name,
  lead: false,
  description: null,
  prompt: `You are ${name}.`,
  model: "openai/gpt-a",
  mode: "code",
  mcpServers: [wiki],
  sharedMcpServers: true,
  sharedDocs: true,
  documents: [],
  ...more,
});
const team: api.Team = {
  name: "default",
  enabled: true,
  running: true,
  sharedDocuments: 2,
  agents: [
    agent("boss", { lead: true }),
    agent("dba", {
      mode: "ask",
      mcpServers: [
        { name: "postgres", own: true, connected: true, tools: [{ name: "query", description: null }] },
        { name: "backup", own: true, connected: false, tools: [] },
      ],
      sharedMcpServers: false,
      sharedDocs: false,
      documents: [{ scope: "project", name: "schema.md", path: "/p/schema.md", bytes: 10 }],
    }),
  ],
};
const config = {
  team: { enabled: true, lead: { name: "boss", prompt: "x" }, agents: { dba: { prompt: "y" } } },
};

beforeEach(() => {
  vi.clearAllMocks();
  startWith({ project: "/project" });
  vi.mocked(api.loadLibrary).mockResolvedValue({ path: "", sources: [], error: null });
  vi.mocked(api.guardClose).mockResolvedValue(() => {});
  vi.mocked(api.listExtensions).mockResolvedValue({ installed: [], problems: [], catalog: [], sources: {} });
  vi.mocked(api.listWorktrees).mockResolvedValue({ worktrees: [], problem: null });
  vi.mocked(api.chatFiles).mockResolvedValue([]);
  vi.mocked(api.lastChange).mockResolvedValue(null);
  vi.mocked(api.listSessions).mockResolvedValue([]);
  vi.mocked(api.listDocuments).mockResolvedValue({ documents: team.agents[1]!.documents, formats: "md" });
  vi.mocked(api.loadConfig).mockResolvedValue({
    layers: [
      { id: "user", path: "/user.json", exists: true, values: {}, error: null },
      { id: "project", path: "/project/.persuader.conf.json", exists: true, values: config, error: null },
    ],
    repository: null,
    environment: [],
  });
  vi.mocked(api.startAgent).mockResolvedValue({
    version: "0.9.2",
    files: true,
    undo: true,
    memory: true,
    docs: true,
    team: true,
    sessions: true,
    sessionId: "s",
    model: "openai/gpt-a",
    options: [],
    modes: { currentModeId: "code", availableModes: [{ id: "code", name: "Code" }] },
  });
});
afterEach(cleanup);

const go = async (name: string | RegExp) => user.click(await screen.findByRole("button", { name }));

async function open(shown: api.Team | null) {
  vi.mocked(api.getTeam).mockResolvedValue({ team: shown, teams: shown ? [shown.name] : [] });
  render(<App />);
  await go("Start agent");
  await screen.findByText("running");
  await go("AI Teams");
}

test("shows who leads and what each agent knows and can use", async () => {
  await open(team);
  const chart = await screen.findByRole("list", { name: "AI Team" });
  const [lead, dba] = within(chart).getAllByRole("button");
  expect(lead!.textContent).toBe("boss");
  // The lead contains the members, so it says that it leads only once.
  expect(within(chart).getAllByText("Leads the team")).toHaveLength(1);
  expect(within(chart).getByText("Shared: wiki")).toBeTruthy();
  expect(within(chart).getByText("Shared: 2 documents")).toBeTruthy();
  const card = within(dba!.closest("li")!);
  card.getByText("openai/gpt-a · Only answers");
  card.getByText("You are dba.");
  expect(card.getByText("postgres").parentElement!.textContent).toBe("postgres 1");
  expect(card.getByText("backup").parentElement!.textContent).toBe("backup not connected");
  card.getByText("schema.md");
  expect(card.getAllByText("Only its own")).toHaveLength(2);

  // At first the lead, then the chosen agent.
  expect(screen.getByRole("heading", { name: "boss" })).toBeTruthy();
  expect(screen.getByText("Searches the wiki.")).toBeTruthy();
  await user.click(dba!);
  expect(dba!.getAttribute("aria-pressed")).toBe("true");
  expect(screen.getByRole("heading", { name: "dba" })).toBeTruthy();
  expect(screen.getByText("query")).toBeTruthy();
});

test("shows the knowledge areas of an agent and which of them are empty", async () => {
  const [boss, dba] = team.agents as [api.TeamAgent, api.TeamAgent];
  const areas = [{ name: "SAP", documents: 2 }];
  const limited = { ...boss, knowledge: ["sap", "legal"] };
  await open({ ...team, areas, agents: [limited, { ...dba, sharedDocs: true, knowledge: [] }] });
  const chart = await screen.findByRole("list", { name: "AI Team" });
  within(chart).getByText("Shared: sap, legal");
  const list = screen.getByRole("list", { name: "Knowledge areas" });
  expect(within(list).getAllByRole("listitem").map((item) => item.textContent)).toEqual([
    "sap 2 documents",
    "legal no documents",
  ]);
  await go("dba");
  screen.getByText(/does not find the shared documents/);
  expect(screen.queryByRole("list", { name: "Knowledge areas" })).toBeNull();
});

test("documents are added for the chosen agent only", async () => {
  await open(team);
  await go("dba");
  await waitFor(() => expect(api.listDocuments).toHaveBeenLastCalledWith(ANY, "dba"));
  vi.mocked(api.chooseDocuments).mockResolvedValue(["/x.md"]);
  await go("Add files…");
  expect(api.addDocuments).toHaveBeenCalledWith(ANY, "project", ["/x.md"], { agent: "dba" });
  // The card follows.
  await waitFor(() => expect(api.getTeam).toHaveBeenCalledTimes(2));
  vi.mocked(api.confirmDelete).mockResolvedValue(true);
  await go("Delete schema.md");
  expect(api.deleteDocument).toHaveBeenCalledWith(ANY, team.agents[1]!.documents![0], "dba");
});

test("an agent is changed in the file that defines it", async () => {
  await open(team);
  await go("dba");
  await go("Edit dba");
  expect(screen.getByRole("heading", { name: "AI Team members" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Workspace config" }).getAttribute("aria-pressed")).toBe("true");
  await waitFor(() =>
    expect(document.activeElement?.closest("[data-path]")?.getAttribute("data-path")).toContain("team.agents.dba"),
  );
});

test("says why no team works", async () => {
  await open(null);
  expect(await screen.findByRole("heading", { name: "No AI Team yet" })).toBeTruthy();
  cleanup();
  await open({ ...team, enabled: false, running: false });
  expect(await screen.findByText("Team mode is off")).toBeTruthy();
  // Not started is no failure.
  expect(screen.queryByText("not connected")).toBeNull();
  cleanup();
  await open({ ...team, running: false });
  expect(await screen.findByText("The AI Team starts with your first message")).toBeTruthy();
});

test("other teams of the config are shown and changed where they are defined", async () => {
  const web: api.Team = {
    ...team,
    name: "web",
    enabled: false,
    running: false,
    agents: [agent("boss", { id: "web.boss", lead: true }), agent("coder", { id: "web.coder" })],
  };
  vi.mocked(api.getTeam).mockImplementation(async (_, name) => ({
    team: name === "web" ? web : team,
    teams: ["default", "web"],
  }));
  render(<App />);
  await go("Start agent");
  await screen.findByText("running");
  await go("AI Teams");
  await go("web");
  expect(await screen.findByText("This AI Team works on Kanban boards")).toBeTruthy();
  await go("coder");
  // The agents of all teams have their documents next to each other.
  await waitFor(() => expect(api.listDocuments).toHaveBeenLastCalledWith(ANY, "web.coder"));
  await go("Edit coder");
  expect(screen.getByRole("heading", { name: "More AI Teams" })).toBeTruthy();
});
