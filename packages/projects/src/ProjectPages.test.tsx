import { composeStories } from "@storybook/react-vite";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { MAX_ATTACHMENT, PHASES, ROLES, type Me, type WorkItem } from "./api.ts";
import { ProjectsProvider, type ProjectsContext } from "./context.tsx";
import artefactsDe from "./locales/artefacts.de.json";
import artefactsEn from "./locales/artefacts.en.json";
import de from "./locales/de.json";
import en from "./locales/en.json";
import type { Live } from "./live.ts";
import { moved } from "./pages/BoardPage.tsx";
import { areaOf, ProjectPages } from "./ProjectPages.tsx";
import * as stories from "./ProjectPages.stories.tsx";
import {
  ADA,
  BOARD,
  BOB,
  fakeServer,
  HANDBOOK,
  OVERVIEW,
  PROJECT_ANSWER,
  PROJECT_DETAILS,
  TEAM,
  type Routes,
} from "./testing.tsx";

const user = userEvent.setup();
afterEach(cleanup);

/** Opens the pages at an address and says what they asked the server for and where they went. */
function open(path: string, routes: Routes = {}, me: Me = ADA, live?: Live, more: Partial<ProjectsContext> = {}) {
  const { api, calls } = fakeServer(routes);
  const visited: string[] = [];
  const opened: string[] = [];
  const view = (path: string) => (
    <ProjectsProvider
      value={{
        api,
        me,
        live,
        ...more,
        language: "en",
        openLink: (url) => void opened.push(url),
        navigate: (path) => {
          visited.push(path);
          shown.rerender(view(path));
        },
      }}
    >
      <ProjectPages path={path} />
    </ProjectsProvider>
  );
  const shown = render(view(path));
  return { calls, visited, opened, changes: () => calls.filter(([key]) => !key.startsWith("GET")) };
}

/** A question can be answered only after a moment, see `Approval`. */
async function answer(name: string) {
  const button = screen.getByRole("button", { name });
  await waitFor(() => expect(button).toHaveProperty("disabled", false));
  await user.click(button);
}

test.each(Object.entries(composeStories(stories)))("the story %s shows its page", async (_, Story) => {
  render(<Story />);
  expect((await screen.findAllByRole("heading")).length).toBeGreaterThan(0);
  expect(screen.queryByRole("alert")).toBeNull();
});

test("all texts are in both languages, for every role and document", () => {
  const keys = (value: object, path = ""): string[] =>
    Object.entries(value).flatMap(([key, inner]) =>
      typeof inner === "string" ? [path + key] : keys(inner as object, `${path}${key}.`),
    );
  expect(keys(de)).toEqual(keys(en));
  expect(keys(artefactsDe)).toEqual(keys(artefactsEn));
  const roles = Object.values(ROLES).flatMap((groups) => Object.values(groups).flat());
  expect(Object.keys(en.roles.name)).toEqual(roles);
  expect(Object.keys(en.units.phase)).toEqual([...PHASES]);
});

test("addresses belong to an area", () => {
  expect(["/portfolios", "/projects/1", "/boards/1", "/teams", "/", "/users"].map(areaOf)).toEqual([
    "portfolios",
    "projects",
    "projects",
    "teams",
    null,
    null,
  ]);
});

test("the overview shows what is in a portfolio, also in its programmes", async () => {
  const { visited } = open("/portfolios");
  const portfolio = await screen.findByRole("table", { name: "Digital services" });
  for (const name of ["Citizen portal", "Online applications", "Payments", "Accessibility"]) {
    expect(within(portfolio).getByRole("button", { name })).toBeTruthy();
  }
  const standalone = screen.getByRole("table", { name: "In no portfolio" });
  await user.click(within(standalone).getByRole("button", { name: "Intranet" }));
  expect(visited).toEqual(["/projects/x4"]);
});

test("projects in a portfolio that the user cannot open are shown without it", async () => {
  const units = OVERVIEW.units.filter(({ id }) => id === "x1");
  const { visited } = open(
    "/portfolios",
    { "GET /api/v1/units": () => ({ body: { ...OVERVIEW, create_portfolio: false, units } }) },
    BOB,
  );
  const table = await screen.findByRole("table", { name: "Other programmes and projects" });
  expect(screen.queryByText("There are no portfolios yet.")).toBeNull();
  await user.click(within(table).getByRole("button", { name: "Online applications" }));
  expect(visited).toEqual(["/projects/x1"]);
});

test("a programme is created in the only portfolio that the user manages", async () => {
  const { visited, changes } = open(
    "/portfolios",
    {
      "GET /api/v1/units": () => ({ body: { ...OVERVIEW, create_portfolio: false, create_programme: false } }),
      "POST /api/v1/units": () => ({ body: { id: "g1" } }),
    },
    BOB,
  );
  await user.click(await screen.findByRole("button", { name: "New programme" }));
  expect(screen.queryByRole("button", { name: "New portfolio" })).toBeNull();
  await screen.findByRole("option", { name: "Digital services" });
  await user.type(screen.getByLabelText("Name"), "Payments");
  await user.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(visited).toEqual(["/portfolios/g1"]));
  expect(changes()).toEqual([
    ["POST /api/v1/units", { kind: "programme", name: "Payments", description: "", parent_id: "f1" }],
  ]);
});

test("a gate stays closed until its documents are approved", async () => {
  const { visited, changes } = open("/projects/x1");
  await user.click(await screen.findByRole("button", { name: "Go to the next phase" }));
  const drawer = screen.getByRole("dialog");
  expect(within(drawer).getByText("These documents have to be approved first")).toBeTruthy();
  expect(within(drawer).queryByRole("button", { name: "Go to the next phase" })).toBeNull();
  await user.click(within(drawer).getByRole("button", { name: /Open/ }));
  expect(visited).toEqual(["/projects/x1/documents/project_work_plan"]);
  expect(changes()).toEqual([]);
});

test("a step names where the user has seen the project, with a reason", async () => {
  const { changes } = open("/projects/x1");
  await user.click(await screen.findByRole("button", { name: "Suspend" }));
  const drawer = screen.getByRole("dialog");
  await user.type(within(drawer).getByLabelText("Reason"), "No budget");
  await user.click(within(drawer).getByRole("button", { name: "Suspend" }));
  await waitFor(() =>
    expect(changes()).toEqual([
      [
        "POST /api/v1/units/x1/steps",
        { step: "suspend", status: "running", phase: "planning", note: "No budget", priority: null },
      ],
    ]),
  );
});

test("roles are given and taken, the own one only after a question", async () => {
  const { changes } = open("/projects/x1/roles", {}, { ...ADA, role: "user" });
  await user.click(await screen.findByLabelText("Give Project Core Team to"));
  // Bob and Eve have the role already.
  expect(screen.queryByRole("option", { name: /Bob/ })).toBeNull();
  await user.click(screen.getByRole("option", { name: /Ada/ }));
  await waitFor(() => expect(changes().at(-1)?.[0]).toBe("PUT /api/v1/units/x1/roles/pct/1"));

  await user.click(screen.getByRole("button", { name: "Take Project Owner from Ada Lovelace" }));
  expect(changes()).toHaveLength(1);
  await answer("Give up");
  await waitFor(() => expect(changes().at(-1)?.[0]).toBe("DELETE /api/v1/units/x1/roles/po/1"));
});

test("a new document starts with its template, and unsaved text is not lost", async () => {
  const { changes } = open("/projects/x1/documents/project_work_plan");
  await user.click(await screen.findByRole("button", { name: "Start with the template" }));
  const text = screen.getByLabelText("Text (Markdown)");
  expect((text as HTMLTextAreaElement).value).toContain("## ");
  await user.clear(text);
  await user.type(text, "# Plan");
  await user.click(screen.getByRole("button", { name: "Cancel" }));
  await answer("Keep editing");
  await user.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() =>
    expect(changes()).toEqual([
      ["PUT /api/v1/units/x1/documents/project_work_plan", { content: "# Plan", version: 0 }],
    ]),
  );
});

test("the version that was read is approved", async () => {
  const { changes } = open("/projects/x1/documents/project_handbook");
  await user.click(await screen.findByRole("button", { name: "Approve" }));
  await user.click(screen.getByRole("button", { name: "Approve" }));
  await waitFor(() =>
    expect(changes()).toEqual([
      [
        "POST /api/v1/units/x1/documents/project_handbook/decision",
        { decision: "approve", version: 2, note: "" },
      ],
    ]),
  );
});

test("whoever may only read a document gets no buttons", async () => {
  open("/projects/x1/documents/project_handbook", {
    "GET /api/v1/units/x1/documents/project_handbook": () => ({
      body: { ...HANDBOOK, can_write: false, can_approve: false },
    }),
  });
  await screen.findByRole("heading", { name: "Approach" });
  expect(screen.getAllByRole("button").map(({ textContent }) => textContent)).toEqual(["All documents"]);
});

test("a document cannot bring its own pages, pictures or scripts", async () => {
  const content = '<img src=x onerror=alert(1)> ![a](https://a.example/a.png) [bad](javascript:alert(1)) [good](https://b.example/)';
  const { opened } = open("/projects/x1/documents/project_handbook", {
    "GET /api/v1/units/x1/documents/project_handbook": () => ({ body: { ...HANDBOOK, content } }),
  });
  await user.click(await screen.findByRole("link", { name: "good" }));
  expect(opened).toEqual(["https://b.example/"]);
  expect(document.querySelector("img, script")).toBeNull();
  expect(document.querySelector('[href^="javascript"]')).toBeNull();
});

test("a new project belongs to the chosen teams and portfolio", async () => {
  const { visited, changes } = open("/projects");
  await user.click(await screen.findByRole("button", { name: "New project" }));
  await user.type(screen.getByLabelText("Name"), "Shop");
  await user.click(await screen.findByLabelText("Web"));
  await user.selectOptions(screen.getByLabelText("Portfolio or programme"), "Digital services (Portfolio)");
  await user.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(visited).toEqual(["/projects/x1"]));
  expect(changes()).toEqual([
    ["POST /api/v1/projects", { name: "Shop", description: "", parent_id: "f1", teams: ["t1"] }],
  ]);
});

test("a change of a project keeps its place and teams", async () => {
  const { changes } = open("/projects/x1", {
    "GET /api/v1/directory": () => ({ body: { people: [], teams: [{ id: "t1", name: "Web" }], units: [] } }),
  });
  await user.click(await screen.findByRole("button", { name: "Edit" }));
  await user.type(screen.getByLabelText("Name"), "!");
  await user.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(changes()).toHaveLength(1));
  expect(changes()[0]).toEqual([
    "PUT /api/v1/projects/x1",
    { name: "Online applications!", description: PROJECT_ANSWER.description, parent_id: "g1", teams: ["t1"], version: 1 },
  ]);
});

test("only what the user may do is offered", async () => {
  const details = { ...PROJECT_DETAILS, manage: false, can_delete: false, steps: [], assign: [] };
  open(
    "/projects/x1",
    {
      "GET /api/v1/units/x1": () => ({ body: details }),
      "GET /api/v1/projects/x1": () => ({ body: { ...PROJECT_ANSWER, manage: false, can_delete: false } }),
    },
    BOB,
  );
  await screen.findByRole("heading", { name: "Online applications" });
  for (const name of ["Edit", "Delete", "New board", "Suspend"]) {
    expect(screen.queryByRole("button", { name }), name).toBeNull();
  }
});

test("a lead adds a member and is asked before giving up the lead", async () => {
  const { calls, changes } = open("/teams", {}, { ...ADA, role: "user" });
  await user.click(await screen.findByLabelText("Add a member"));
  expect(screen.queryByRole("option", { name: /Bob/ })).toBeNull();
  await user.click(screen.getByRole("option", { name: /Eve/ }));
  await waitFor(() => expect(calls).toContainEqual(["PUT /api/v1/teams/t1/members/3", { role: "member" }]));

  await user.selectOptions(screen.getByLabelText(`Role of ${ADA.name}`), "member");
  expect(screen.getByText(`Give up your own lead of “${TEAM.name}”?`)).toBeTruthy();
  expect(changes()).toHaveLength(1);
  expect(screen.queryByRole("button", { name: "New team" })).toBeNull();
});

test("a work item is moved, and unsaved text is not lost", async () => {
  const { calls } = open("/boards/b1", {
    "PUT /api/v1/boards/b1/items/1": () => ({ status: 409, body: { error: "outdated" } }),
  });
  await user.click(await screen.findByRole("button", { name: "Save a draft" }));
  await user.selectOptions(screen.getByLabelText("Lane"), "ready");
  const move = ["POST /api/v1/boards/b1/items/1/move", { lane: "ready", before: null }];
  await waitFor(() => expect(calls).toContainEqual(move));

  await user.type(screen.getByLabelText("Title"), "!");
  // Eve is in no team, but has a role in the project.
  await user.selectOptions(screen.getByLabelText("Assigned to"), "3");
  await user.click(screen.getByRole("button", { name: "Upload a certificate" }));
  await answer("Keep editing");
  await user.click(screen.getByRole("button", { name: "Save" }));
  expect(await screen.findByText(/Somebody else changed the entry/)).toBeTruthy();
  expect(screen.getByLabelText("Title")).toHaveProperty("value", "Save a draft!");
  expect(calls).toContainEqual([
    "PUT /api/v1/boards/b1/items/1",
    { kind: "user_story", title: "Save a draft!", description: "", assignee_id: "3", milestone_id: "m2", agent: null, priority: "must", version: 1 },
  ]);

  await user.click(screen.getByRole("button", { name: "Close" }));
  await answer("Discard");
  await user.click(screen.getByLabelText("Only my items"));
  expect(screen.queryByRole("button", { name: "Save a draft" })).toBeNull();
  expect(screen.getByRole("button", { name: "Upload a certificate" })).toBeTruthy();
});

test("an item gets a priority and goes to a program or a person", async () => {
  const { calls } = open("/boards/b1");
  await user.click(await screen.findByRole("button", { name: "Save a draft" }));
  const assignee = screen.getByLabelText("Assigned to");
  expect(assignee).toHaveProperty("value", "agent:Claude");
  await user.selectOptions(assignee, "Ada Lovelace");
  await user.selectOptions(screen.getByLabelText("Priority"), "");
  await user.click(screen.getByRole("button", { name: "Save" }));
  const sent = () => calls.findLast(([call]) => call === "PUT /api/v1/boards/b1/items/1")![1];
  await waitFor(() => expect(sent()).toMatchObject({ assignee_id: ADA.id, agent: null, priority: null }));
  await user.click(screen.getByRole("button", { name: "Close" }));

  await user.selectOptions(screen.getByLabelText("Filter by priority"), "Must");
  expect(screen.getByRole("button", { name: "Save a draft" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Upload a certificate" })).toBeNull();
});

test("an item waits for others, which are found by typing", async () => {
  const { calls, visited } = open("/boards/b1");
  const card = (await screen.findByRole("button", { name: "Save a draft" })).closest("li")!;
  // The one that is done does not count.
  expect(within(card).getByText("Blocked by #3")).toBeTruthy();
  await user.click(within(card).getByRole("button"));
  const list = screen.getByRole("list", { name: "Predecessors" });
  expect(within(list).getAllByRole("listitem").map(({ textContent }) => textContent)).toEqual([
    "#3 Date is wrong in SafariWork in ProgressRemove",
    "#4 Texts in plain languageDoneRemove",
  ]);

  // Neither itself nor what somebody has begun.
  await user.click(screen.getByLabelText("Predecessors", { selector: "input" }));
  expect(within(screen.getByRole("listbox")).getAllByRole("option")).toHaveLength(2);
  await user.keyboard("mail{Enter}");
  await user.click(screen.getByRole("button", { name: "Remove #4 Texts in plain language" }));
  await user.click(screen.getByRole("button", { name: "Save" }));
  const sent = () => calls.find(([call]) => call === "PUT /api/v1/boards/b1/items/1")?.[1];
  await waitFor(() => expect(sent()).toBeTruthy());
  expect(sent()).toHaveProperty("predecessors", [
    { board_id: "b1", number: 3 },
    { board_id: "b2", number: 3 },
  ]);
  // Others may have changed them in the meantime.
  expect(sent()).not.toHaveProperty("successors");

  await user.click(screen.getByRole("button", { name: "#3 Move the mail server" }));
  expect(visited).toEqual(["/boards/b2/items/3"]);
});

test("links that others make appear, and text of the user stays", async () => {
  let board = BOARD;
  const { calls } = open("/boards/b1", { "GET /api/v1/boards/b1": () => ({ body: board }) });
  await user.click(await screen.findByRole("button", { name: "Upload a certificate" }));
  const successors = [BOARD.candidates![2]!];
  board = { ...BOARD, items: BOARD.items.map((item) => (item.number === 2 ? { ...item, successors } : item)) };
  // Every move loads the board again.
  await user.selectOptions(screen.getByLabelText("Lane"), "backlog");
  expect(await screen.findByRole("button", { name: "#3 Move the mail server" })).toBeTruthy();
  await user.type(screen.getByLabelText("Title"), "!");
  await user.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(calls.some(([call]) => call.startsWith("PUT"))).toBe(true));
  expect(calls.find(([call]) => call.startsWith("PUT"))![1]).not.toHaveProperty("successors");
});

test("a duplicate starts in the backlog and is opened", async () => {
  const { calls } = open("/boards/b1", { "POST /api/v1/boards/b1/items": () => ({ status: 201, body: { number: 9 } }) });
  await user.click(await screen.findByRole("button", { name: "Upload a certificate" }));
  await user.type(screen.getByLabelText("Title"), "!");
  expect(screen.getByRole("button", { name: "Duplicate" })).toHaveProperty("disabled", true);
  await user.type(screen.getByLabelText("Title"), "{Backspace}");
  await user.click(screen.getByRole("button", { name: "Duplicate" }));
  const create = () => calls.find(([call]) => call === "POST /api/v1/boards/b1/items")?.[1];
  await waitFor(() => expect(create()).toBeTruthy());
  expect(create()).toMatchObject({ title: "Upload a certificate (copy)", lane: "backlog", priority: "should", assignee_id: ADA.id });
  expect(JSON.parse(JSON.stringify(create()))).not.toHaveProperty("predecessors");
  expect(await screen.findByText(/^#9/)).toBeTruthy();
});

test("an item moves to a board of another project", async () => {
  const foreign = { id: "b7", name: "Intern", project_id: "x4", team_id: null, version: 1, open: 0, done: 0 };
  const hidden = { ...PROJECT_ANSWER, id: "x5", name: "Only to look at", work: false };
  const { calls, visited } = open("/boards/b1", {
    "GET /api/v1/projects": () => ({
      body: [PROJECT_ANSWER, { ...PROJECT_ANSWER, id: "x4", name: "Intranet", boards: [foreign] }, hidden],
    }),
    "POST /api/v1/boards/b1/items/2/transfer": () => ({ body: { number: 5 } }),
  });
  await user.click(await screen.findByRole("button", { name: "Upload a certificate" }));
  await user.click(screen.getByRole("button", { name: "Move to another board" }));
  const target = await screen.findByLabelText<HTMLSelectElement>("Target board");
  expect([...target.options].map(({ text }) => text)).toEqual(["Choose a board", "Operations", "Intern"]);
  await user.selectOptions(target, "Operations");
  expect(screen.queryByText(/belongs to another project/)).toBeNull();
  await user.selectOptions(target, "Intern");
  expect(screen.getByText(/belongs to another project/)).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Move" }));
  await waitFor(() => expect(visited).toEqual(["/boards/b7/items/5"]));
  expect(calls).toContainEqual(["POST /api/v1/boards/b1/items/2/transfer", { board_id: "b7" }]);
});

test("a server without links offers none and keeps items on their board", async () => {
  const old = { ...BOARD, candidates: undefined, items: BOARD.items.map((item) => ({ ...item, predecessors: undefined })) };
  open("/boards/b1", { "GET /api/v1/boards/b1": () => ({ body: old }) });
  await user.click(await screen.findByRole("button", { name: "Save a draft" }));
  expect(screen.queryByText("Predecessors")).toBeNull();
  expect(screen.queryByRole("button", { name: "Move to another board" })).toBeNull();
  expect(screen.getByRole("button", { name: "Duplicate" })).toBeTruthy();
});

test("a server without priorities is not told of any", async () => {
  const items = [{ ...BOARD.items[0]!, agent: undefined, priority: undefined }];
  const old = { ...BOARD, agents: undefined, items };
  const { calls } = open("/boards/b1", { "GET /api/v1/boards/b1": () => ({ body: old }) });
  await user.click(await screen.findByRole("button", { name: "Save a draft" }));
  expect(screen.queryByLabelText("Priority")).toBeNull();
  expect(screen.queryByText("Attachments")).toBeNull();
  await user.selectOptions(screen.getByLabelText("Assigned to"), "Ada Lovelace");
  await user.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(calls.some(([call]) => call.startsWith("PUT"))).toBe(true));
  const sent = calls.find(([call]) => call.startsWith("PUT"))![1];
  expect(JSON.parse(JSON.stringify(sent))).not.toHaveProperty("agent");
});

test("files are added to an item, saved and deleted", async () => {
  const saveFile = vi.fn(async () => {});
  const { calls } = open(
    "/boards/b1",
    { "GET /api/v1/boards/b1/items/1/attachments/a2": () => ({ body: { name: "Notes.md", content: "SGk=" } }) },
    ADA,
    undefined,
    { saveFile },
  );
  await user.click(await screen.findByRole("button", { name: "Save a draft" }));
  const area = (await screen.findByRole("button", { name: "Add files" })).parentElement!;
  const large = new File(["x"], "video.mp4");
  Object.defineProperty(large, "size", { value: MAX_ATTACHMENT + 1 });
  const files = [new File(["Hi"], "hi.txt"), large, new File([], "empty.txt")];
  fireEvent.drop(area, { dataTransfer: { types: ["Files"], files } });
  expect(await screen.findByText(/not added: video.mp4, empty.txt/)).toBeTruthy();
  const path = "/api/v1/boards/b1/items/1/attachments";
  await waitFor(() => expect(calls).toContainEqual([`POST ${path}`, { name: "hi.txt", content: "SGk=" }]));
  expect(calls.filter(([call]) => call === `POST ${path}`)).toHaveLength(1);

  await user.click(screen.getByRole("button", { name: "Save Notes from the workshop.md" }));
  await waitFor(() => expect(saveFile).toHaveBeenCalledWith("Notes.md", "SGk="));

  await user.click(screen.getByRole("button", { name: "Delete Notes from the workshop.md" }));
  expect(calls.some(([call]) => call.startsWith("DELETE"))).toBe(false);
  await answer("Delete file");
  await waitFor(() => expect(calls).toContainEqual([`DELETE ${path}/a2`, undefined]));
});

test("a plugin of the server says why an item cannot be moved", async () => {
  const refused = { error: "refused", message: "At most 2 items.", plugin: "wip-limit" };
  open("/boards/b1", { "POST /api/v1/boards/b1/items/1/move": () => ({ status: 409, body: refused }) });
  await user.click(await screen.findByRole("button", { name: "Save a draft" }));
  await user.selectOptions(screen.getByLabelText("Lane"), "ready");
  expect(await screen.findByText("A rule of this server does not allow this: At most 2 items.")).toBeTruthy();
  expect(screen.getByLabelText("Lane")).toHaveProperty("value", "backlog");
});

test("the description of a work item is shown as Markdown and written in its editor", async () => {
  const description = "First line\nSecond line\n\n- [x] Draft\n- [ ] Form\n\n<b>raw</b> ![secret](https://example.com/x.png)";
  const items = BOARD.items.map((item) => ({ ...item, description }));
  const { calls } = open("/boards/b1", { "GET /api/v1/boards/b1": () => ({ body: { ...BOARD, items } }) });
  await user.click(await screen.findByRole("button", { name: "Upload a certificate" }));
  const drawer = await screen.findByRole("dialog");
  const boxes = within(drawer).getAllByRole<HTMLInputElement>("checkbox");
  expect(boxes.map(({ checked }) => checked)).toEqual([true, false]);
  // Whoever wrote it without Markdown finds their lines again.
  expect(within(drawer).getByText(/First line/, { selector: "p" }).querySelector("br")).toBeTruthy();
  // Others wrote it: no HTML, and nothing is loaded.
  expect(drawer.querySelector("b, img")).toBeNull();

  await user.click(screen.getByRole("button", { name: "Write" }));
  const text = screen.getByLabelText<HTMLTextAreaElement>("Description");
  expect(text.value).toBe(description);
  await user.clear(text);
  await user.click(screen.getByRole("button", { name: "Heading" }));
  await user.type(text, "Goal");
  await user.click(screen.getByRole("button", { name: "Preview" }));
  expect(within(drawer).getByRole("heading", { name: "Goal" })).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Save" }));
  const saved = calls.find(([key]) => key === "PUT /api/v1/boards/b1/items/2");
  expect(saved?.[1]).toMatchObject({ description: "## Goal" });
});

test("whoever may only look at a board changes nothing", async () => {
  open("/boards/b1", { "GET /api/v1/boards/b1": () => ({ body: { ...BOARD, manage: false, work: false } }) }, BOB);
  expect(await screen.findByText(/You can look at this board/)).toBeTruthy();
  expect(screen.queryByRole("button", { name: /New/ })).toBeNull();
  await user.click(screen.getByRole("button", { name: "Save a draft" }));
  expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
});

test("a moved item goes where the server puts it", () => {
  const items = [1, 2, 3].map((number) => ({ ...BOARD.items[0]!, number }));
  const numbers = (next: WorkItem[]) => next.map(({ number, lane }) => `${number} ${lane}`);
  expect(numbers(moved(items, 3, "backlog", 1))).toEqual(["3 backlog", "1 backlog", "2 backlog"]);
  // 1 is in another lane, so it is no place.
  expect(numbers(moved(items, 2, "ready", 1))).toEqual(["1 backlog", "3 backlog", "2 ready"]);
});

test("a board shows the changes of others at once", async () => {
  let tell: (revision: number | null) => void = () => {};
  const stop = vi.fn();
  const live: Live = {
    watchOverview: () => () => {},
    isConnected: () => true,
    tellsOverview: () => false,
    watch: (_, onChange) => {
      tell = onChange;
      return stop;
    },
  };
  let answer = { ...BOARD, revision: 1 };
  const path = `GET /api/v1/boards/${BOARD.id}`;
  const { calls } = open(`/boards/${BOARD.id}`, { [path]: () => ({ body: answer }) }, ADA, live);
  const loads = () => calls.filter(([key]) => key === path).length;
  await screen.findByRole("heading", { name: BOARD.name });
  // The page knows this one already.
  tell(1);
  expect(loads()).toBe(1);

  answer = { ...BOARD, revision: 2, name: "Renamed by somebody" };
  tell(2);
  await screen.findByRole("heading", { name: "Renamed by somebody" });
  expect(loads()).toBe(2);

  // A hidden page loads only when it is shown again.
  const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
  tell(3);
  tell(4);
  expect(loads()).toBe(2);
  visibility.mockRestore();
  document.dispatchEvent(new Event("visibilitychange"));
  await waitFor(() => expect(loads()).toBe(3));
  cleanup();
  expect(stop).toHaveBeenCalledOnce();
});

/** A server that tells about the overview. */
function liveOverview() {
  const watchers = new Set<() => void>();
  const live: Live = {
    watch: () => () => {},
    watchOverview: (onChange) => {
      watchers.add(onChange);
      return () => void watchers.delete(onChange);
    },
    isConnected: () => true,
    tellsOverview: () => true,
  };
  return { live, watchers, tell: () => act(() => watchers.forEach((watcher) => watcher())) };
}

test("portfolios show the changes of others at once", async () => {
  const { live, watchers, tell } = liveOverview();
  let answer = OVERVIEW;
  const { calls } = open("/portfolios", { "GET /api/v1/units": () => ({ body: answer }) }, ADA, live);
  const portfolio = OVERVIEW.units.find(({ kind }) => kind === "portfolio")!;
  await screen.findByRole("button", { name: portfolio.name });
  const units = OVERVIEW.units.map((unit) => (unit === portfolio ? { ...unit, name: "Renamed by somebody" } : unit));
  answer = { ...OVERVIEW, units };
  // Many changes in a row are loaded together.
  for (let count = 0; count < 5; count++) tell();
  await screen.findByRole("button", { name: "Renamed by somebody" }, { timeout: 3000 });
  expect(calls.filter(([key]) => key === "GET /api/v1/units")).toHaveLength(2);
  cleanup();
  expect(watchers.size).toBe(0);
});

test("the button shows that the server still saves, and the form is sent only once", async () => {
  const path = "/api/v1/units/x1/documents/project_handbook";
  const { changes } = open("/projects/x1/documents/project_handbook", {
    [`GET ${path}`]: () => ({ body: HANDBOOK }),
    [`PUT ${path}`]: () => new Promise(() => {}),
  });
  await user.click(await screen.findByRole("button", { name: "Edit" }));
  await user.type(screen.getByLabelText("Text (Markdown)"), "More");
  await user.click(screen.getByRole("button", { name: "Save" }));
  const button = screen.getByRole("button", { name: "Saving …" });
  expect(button.getAttribute("aria-busy")).toBe("true");
  await user.click(button);
  expect(changes()).toHaveLength(1);
});

test("a change of others neither touches a text that is being written nor is it overwritten", async () => {
  const { live, tell } = liveOverview();
  const path = "/api/v1/units/x1/documents/project_handbook";
  const version = HANDBOOK.document!.version;
  let answer = HANDBOOK;
  const { calls, changes } = open(
    "/projects/x1/documents/project_handbook",
    { [`GET ${path}`]: () => ({ body: answer }), [`PUT ${path}`]: () => ({ status: 409, body: { error: "outdated" } }) },
    ADA,
    live,
  );
  await user.click(await screen.findByRole("button", { name: "Edit" }));
  await user.clear(screen.getByLabelText("Text (Markdown)"));
  await user.type(screen.getByLabelText("Text (Markdown)"), "Mine");
  answer = { ...HANDBOOK, content: "Theirs", document: { ...HANDBOOK.document!, version: version + 1 } };
  tell();
  await waitFor(() => expect(calls.filter(([key]) => key === `GET ${path}`)).toHaveLength(2), { timeout: 3000 });
  expect(await screen.findByText(new RegExp(`Version ${version + 1}`))).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Save" }));
  // The server refuses it, because it names the version that the user has seen.
  expect(changes()).toEqual([[`PUT ${path}`, { content: "Mine", version }]]);
  expect(await screen.findByText(/Somebody else changed the entry/)).toBeTruthy();
  expect(screen.getByLabelText("Text (Markdown)")).toHaveProperty("value", "Mine");
});

test("milestones show when they are due, and a new one is created", async () => {
  const late = { ...PROJECT_ANSWER.milestones![1]!, id: "m9", name: "Pilot office", due: "2020-01-31" };
  const { changes } = open("/projects/x1", {
    "GET /api/v1/projects/x1": () => ({ body: { ...PROJECT_ANSWER, milestones: [...PROJECT_ANSWER.milestones!, late] } }),
  });
  const list = await screen.findByRole("list", { name: "Milestones" });
  const [reached, , , pilot] = within(list).getAllByRole("listitem");
  expect(reached!.textContent).toContain("Nov 30, 2026Concept approvedReached");
  expect(pilot!.textContent).toContain("Overdue");

  await user.click(screen.getByRole("button", { name: "New milestone" }));
  await user.type(screen.getByLabelText("Name"), "Launch");
  await user.type(screen.getByLabelText("Date"), "2027-05-01");
  await user.click(screen.getByRole("button", { name: "Save" }));
  expect(changes()).toEqual([
    [
      "POST /api/v1/projects/x1/milestones",
      { name: "Launch", description: "", due: "2027-05-01", reached: false },
    ],
  ]);
});

test("a milestone is reached or deleted by whoever works in the project", async () => {
  const { changes } = open("/projects/x1");
  await user.click(await screen.findByRole("button", { name: "All offices" }));
  await user.click(screen.getByLabelText("This milestone is reached"));
  await user.click(screen.getByRole("button", { name: "Save" }));
  await user.click(await screen.findByRole("button", { name: "All offices" }));
  await user.click(screen.getByRole("button", { name: "Delete milestone" }));
  await answer("Delete milestone");
  await waitFor(() => expect(changes()).toHaveLength(2));
  expect(changes()).toEqual([
    [
      "PUT /api/v1/milestones/m3",
      { name: "All offices", description: "Every office works with it", due: null, reached: true, version: 1 },
    ],
    ["DELETE /api/v1/milestones/m3", undefined],
  ]);
});

test("without milestones of the server and without the right to work nothing is offered", async () => {
  const { milestones: _, ...older } = PROJECT_ANSWER;
  open("/projects/x1", { "GET /api/v1/projects/x1": () => ({ body: older }) });
  await screen.findByRole("button", { name: "New board" });
  expect(screen.queryByText("Milestones")).toBeNull();
  cleanup();
  open("/projects/x1", { "GET /api/v1/projects/x1": () => ({ body: { ...PROJECT_ANSWER, work: false } }) });
  await screen.findByRole("list", { name: "Milestones" });
  expect(screen.queryByRole("button", { name: "New milestone" })).toBeNull();
  expect(screen.queryByRole("button", { name: "All offices" })).toBeNull();
});

test("a work item belongs to a milestone that is still open", async () => {
  const { changes } = open("/boards/b1");
  expect((await screen.findByRole("button", { name: "Save a draft" })).closest("article, li")!.textContent).toContain(
    "First application online",
  );
  await user.click(screen.getByRole("button", { name: "Upload a certificate" }));
  const select = screen.getByLabelText<HTMLSelectElement>("Milestone");
  expect([...select.options].map(({ text }) => text)).toEqual([
    "No milestone",
    "First application online, by Mar 31, 2099",
    "All offices",
  ]);
  await user.selectOptions(select, "m3");
  await user.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(changes()).toHaveLength(1));
  expect(changes()[0]![1]).toMatchObject({ milestone_id: "m3" });
});
