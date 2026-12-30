import { composeStories } from "@storybook/react-vite";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import type { Project } from "./api.ts";
import type { Live } from "./live.ts";
import * as stories from "./OwnWork.stories.tsx";
import { MyTeamPage } from "./pages/MyTeamPage.tsx";
import { TodoPage } from "./pages/TodoPage.tsx";
import { ProjectsProvider } from "./context.tsx";
import { ADA, BOARD, BOB, Demo, fakeServer, PROJECT_ANSWER, TEAM, type Routes } from "./testing.tsx";
import { byUrgency, missingBoards, teamBoards, type OwnItem } from "./work.ts";

const user = userEvent.setup();
afterEach(cleanup);
const titles = () =>
  within(screen.getByRole("table", { name: "ToDo" }))
    .getAllByRole("button")
    .map(({ textContent }) => textContent);

test.each(Object.entries(composeStories(stories)))("the story %s has no error", async (_, Story) => {
  render(<Story />);
  await waitFor(() => expect(screen.queryByText(/Loading|geladen/)).toBeNull());
  expect(screen.queryByRole("alert")).toBeNull();
});

test("the list has the user's items of all boards, those in work first, and opens them", async () => {
  const visited: string[] = [];
  render(
    <Demo path="/" onNavigate={(path) => visited.push(path)}>
      <TodoPage />
    </Demo>,
  );
  await screen.findByRole("table", { name: "ToDo" });
  expect(titles()).toEqual(["Restore a backup", "Renew the certificate", "Upload a certificate"]);
  await user.click(screen.getByRole("button", { name: "Upload a certificate" }));
  expect(visited).toEqual(["/boards/b1/items/2"]);
  // The board shows the item at once.
  expect(await screen.findByRole("dialog", { name: "Upload a certificate" })).toBeTruthy();
});

test("done items are shown on request, and boards without open ones are asked for only then", async () => {
  const items = BOARD.items.map((item) => ({ ...item, lane: "done", assignee_id: ADA.id }));
  const boards = [{ ...PROJECT_ANSWER.boards[0]!, open: 0, done: 4 }];
  const routes: Routes = {
    "GET /api/v1/projects": () => ({ body: [{ ...PROJECT_ANSWER, boards }] }),
    "GET /api/v1/boards/b1": () => ({ body: { ...BOARD, items } }),
  };
  const { api, calls } = fakeServer(routes);
  render(
    <ProjectsProvider value={{ api, me: ADA, language: "en", navigate: () => {}, openLink: () => {} }}>
      <TodoPage />
    </ProjectsProvider>,
  );
  await screen.findByText("Nothing is assigned to you.");
  expect(calls.map(([key]) => key)).toEqual(["GET /api/v1/projects"]);
  await user.click(screen.getByLabelText("Also show done ones"));
  await screen.findByRole("table", { name: "ToDo" });
  expect(titles()).toHaveLength(4);
});

test("a board that is gone does not hide the others, any other failure is told", async () => {
  const gone: Routes = { "GET /api/v1/boards/b1": () => ({ status: 404, body: { error: "not_found" } }) };
  render(
    <Demo path="/" routes={gone}>
      <TodoPage />
    </Demo>,
  );
  await screen.findByRole("table", { name: "ToDo" });
  expect(titles()).toHaveLength(2);
  cleanup();
  render(
    <Demo path="/" routes={{ "GET /api/v1/boards/b1": () => ({ status: 500, body: { error: "internal" } }) }}>
      <TodoPage />
    </Demo>,
  );
  expect(await screen.findByRole("alert")).toBeTruthy();
});

test("a change of another client loads only the board that has changed", async () => {
  let revision = 1;
  let items = BOARD.items;
  const boards = () => PROJECT_ANSWER.boards.map((board) => ({ ...board, revision: board.id === "b1" ? revision : 1 }));
  const { api, calls } = fakeServer({
    "GET /api/v1/projects": () => ({ body: [{ ...PROJECT_ANSWER, boards: boards() }] }),
    "GET /api/v1/boards/b1": () => ({ body: { ...BOARD, revision, items } }),
    "GET /api/v1/boards/b2": () => ({ body: { ...BOARD, id: "b2", revision: 1, items: [] } }),
  });
  const watchers = new Map<string, (revision: number | null) => void>();
  const live: Live = {
    watch: (board, onChange) => {
      watchers.set(board, onChange);
      return () => void watchers.delete(board);
    },
    watchOverview: () => () => {},
    isConnected: () => true,
    tellsOverview: () => false,
  };
  render(
    <ProjectsProvider value={{ api, me: ADA, live, language: "en", navigate: () => {}, openLink: () => {} }}>
      <TodoPage />
    </ProjectsProvider>,
  );
  await screen.findByRole("table", { name: "ToDo" });
  await waitFor(() => expect([...watchers.keys()]).toEqual(["b1", "b2"]));
  calls.length = 0;
  // The page knows this state already.
  act(() => watchers.get("b1")!(1));
  revision = 2;
  items = items.map((item) => ({ ...item, assignee_id: ADA.id }));
  act(() => watchers.get("b1")!(2));
  await waitFor(() => expect(titles()).toHaveLength(3));
  expect(calls.map(([key]) => key)).toEqual(["GET /api/v1/projects", "GET /api/v1/boards/b1"]);
});

test("boards belong to the teams of the user, not to other teams of the project", () => {
  const board = (id: string, team_id: string | null) => ({ ...PROJECT_ANSWER.boards[0]!, id, team_id });
  const others = { id: "t2", name: "Data", members: [TEAM.members[0]!] };
  const projects: Project[] = [
    {
      ...PROJECT_ANSWER,
      teams: [{ id: TEAM.id, name: TEAM.name, members: TEAM.members }, others],
      boards: [board("own", TEAM.id), board("other", "t2"), board("open", null)],
    },
    { ...PROJECT_ANSWER, id: "x9", teams: [others], boards: [board("foreign", null)] },
  ];
  const shown = (id: string) =>
    teamBoards(projects, id).map(({ team, boards }) => [team?.name, boards.map(({ board }) => board.id)]);
  expect(shown(BOB.id)).toEqual([
    ["Web", ["own"]],
    [undefined, ["open"]],
  ]);
  expect(shown(ADA.id)).toEqual([
    ["Data", ["other"]],
    ["Web", ["own"]],
    [undefined, ["open", "foreign"]],
  ]);
  expect(shown("nobody")).toEqual([]);
});

test("the page of the teams opens a board", async () => {
  const visited: string[] = [];
  render(
    <Demo path="/" me={BOB} onNavigate={(path) => visited.push(path)}>
      <MyTeamPage />
    </Demo>,
  );
  const own = await screen.findByRole("list", { name: "Boards: Web" });
  expect(within(own).queryByRole("button", { name: "Operations" })).toBeNull();
  await user.click(within(own).getByRole("button", { name: "Application form" }));
  expect(visited).toEqual(["/boards/b1"]);
});

test("without boards the page says what is missing, and leads there", async () => {
  const board = (team_id: string | null) => ({ ...PROJECT_ANSWER.boards[0]!, team_id });
  const team = { id: TEAM.id, name: TEAM.name, members: TEAM.members };
  const data = { id: "t2", name: "Data", members: [] };
  const project = (values: Partial<Project>): Project => ({ ...PROJECT_ANSWER, ...values });
  const reason = (...projects: Project[]) => missingBoards(projects, [TEAM], ADA.id).reason;
  expect(missingBoards([], [{ ...TEAM, members: [] }], ADA.id).reason).toBe("no_team");
  // An administrator sees the project, but no team of theirs works on it.
  expect(reason(project({ teams: [data], boards: [board(null)] }))).toBe("no_project");
  expect(reason(project({ teams: [team], boards: [] }))).toBe("no_board");
  const others = project({ teams: [team, data], boards: [board("t2")] });
  expect(reason(others)).toBe("other_team");

  const visited: string[] = [];
  render(
    <Demo path="/" routes={{ "GET /api/v1/projects": () => ({ body: [others] }) }} onNavigate={(path) => visited.push(path)}>
      <MyTeamPage />
    </Demo>,
  );
  await screen.findByText("Another team is responsible for the boards of your projects.");
  await user.click(screen.getByRole("button", { name: `Open ${others.name}` }));
  expect(visited).toEqual([`/projects/${others.id}`]);
});

test("in each lane the most important comes first, and what won't be done after the rest", () => {
  const own = (number: number, values: Partial<OwnItem["item"]>) =>
    ({ item: { ...BOARD.items[0]!, number, priority: null, lane: "ready", ...values } }) as OwnItem;
  const all = [
    own(1, { priority: "wont" }),
    own(2, {}),
    own(3, { priority: "could" }),
    own(4, { priority: "must" }),
    own(5, { lane: "in_progress" }),
  ];
  expect(all.sort(byUrgency).map(({ item }) => item.number)).toEqual([5, 4, 3, 2, 1]);
});
