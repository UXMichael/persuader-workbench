import { cleanup, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, expect, test } from "vitest";
import { ProjectsProvider, type WorkflowTool } from "./context.tsx";
import { forgetDrafts } from "./pages/WorkflowPage.tsx";
import { ProjectPages } from "./ProjectPages.tsx";
import { definitionOf, TEMPLATES } from "./templates.ts";
import { LanguageContext, useTexts, type Language } from "./texts.ts";
import { ADA, fakeServer, type Routes } from "./testing.tsx";
import { DEFINITION, fakeTool, RUN, WORKFLOW, WORKFLOWS } from "./testing.workflows.tsx";
import {
  connected,
  emptyDefinition,
  newStep,
  placeholders,
  problemsOf,
  withoutStep,
  withStep,
  type AgentStep,
  type Definition,
  type ProjectWorkflows,
} from "./workflows.ts";

const user = userEvent.setup();
afterEach(() => {
  cleanup();
  forgetDrafts();
});

const codes = (definition: Definition) => problemsOf(definition).map(({ at, code }) => `${at} ${code}`);
const stepOf = (definition: Definition, id: string) => definition.steps.find((step) => step.id === id)!;

function open(path: string, routes: Routes = {}, tool?: WorkflowTool) {
  const { api, calls } = fakeServer(routes);
  const visited: string[] = [];
  const view = (path: string) => (
    <ProjectsProvider
      value={{
        api,
        me: ADA,
        language: "en",
        openLink: () => {},
        workflows: tool,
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
  return { visited, changes: () => calls.filter(([key]) => !key.startsWith("GET")), shown };
}

const button = (name: string | RegExp) => screen.getByRole("button", { name });
/** A question can be answered only after a moment, see `Approval`. */
async function answer(name: string) {
  const found = screen.getAllByRole("button", { name }).at(-1)!;
  await waitFor(() => expect(found).toHaveProperty("disabled", false));
  await user.click(found);
}

test("a complete workflow has no problems, and each gap is found where it is", () => {
  expect(problemsOf(DEFINITION)).toEqual([]);
  expect(codes(emptyDefinition())).toEqual(["start no_start"]);

  const alone = { ...emptyDefinition(), steps: [newStep("agent", "Plan", { x: 0, y: 0 })] };
  const id = alone.steps[0]!.id;
  expect(codes(alone)).toEqual(["start no_start", `${id} unreachable`, `${id} no_agent`, `${id} no_task`]);

  const ruleless = { ...DEFINITION, lines: DEFINITION.lines.map((line) => ({ ...line, rule: null })) };
  expect(codes(ruleless)).toEqual(["fine no_otherwise"]);
  expect(codes(withoutStep(DEFINITION, "release"))).toEqual(["fine few_ways"]);
  const asked = withStep(DEFINITION, { ...stepOf(DEFINITION, "fine"), by: "agent", agent: "a3" } as never);
  expect(codes(asked)).toEqual(["l7 unnamed_way"]);
  const returned = connected(DEFINITION, "release", "code");
  returned.lines.at(-1)!.outcome = "returned";
  expect(codes(returned)).toEqual(["release no_approved"]);
  expect(codes(withStep(DEFINITION, { ...stepOf(DEFINITION, "docs"), task: "{{Nobody}}" }))).toEqual([
    "docs unknown_step",
  ]);
});

test("texts follow when a step gets another name", () => {
  const renamed = withStep(DEFINITION, { ...stepOf(DEFINITION, "plan"), name: "Design" });
  expect(stepOf(renamed, "code").task).toBe("Do what the plan says.\n\n{{Design}}");
  expect(problemsOf(renamed)).toEqual([]);
  expect(placeholders("{{input}} {{ Plan }} {{}} {{{Plan}}")).toEqual(["input", "Plan", "Plan"]);
});

test("a step is added, filled in and saved as a new version", async () => {
  const { changes } = open("/workflows/w1");
  await user.click(await screen.findByRole("button", { name: "Release" }));
  await user.click(button("Add: Agent"));
  // It opens, and a line leads to it from the step that was open.
  expect(screen.getByRole("dialog", { name: "Step" })).toBeTruthy();
  await user.selectOptions(screen.getByLabelText("Agent"), "Developer");
  await user.type(screen.getByLabelText("Task"), "Release ");
  await user.click(within(screen.getByRole("group", { name: "Insert" })).getByRole("button", { name: "Review" }));
  await user.click(button("Save"));
  const [key, body] = changes()[0]! as [string, { version: number; definition: Definition }];
  expect(key).toBe("PUT /api/v1/workflows/w1");
  expect(body.version).toBe(7);
  const step = body.definition.steps.at(-1) as AgentStep;
  expect(step).toMatchObject({ kind: "agent", name: "Step", agent: "a2" });
  expect(body.definition.lines.at(-1)).toMatchObject({ from: "release", to: step.id });
});

test("undo and discard bring back what was there, and a drawing survives another page", async () => {
  const { shown } = open("/workflows/w1");
  await user.click(await screen.findByRole("button", { name: "Handbook" }));
  await user.click(button("Remove step"));
  expect(screen.queryByRole("button", { name: "Handbook" })).toBeNull();
  expect(screen.getByText("Not saved")).toBeTruthy();
  shown.unmount();
  open("/workflows/w1");
  expect(await screen.findByText("Not saved")).toBeTruthy();
  await user.click(button("Undo"));
  expect(button("Handbook")).toBeTruthy();
  expect(screen.queryByText("Not saved")).toBeNull();
});

test("a new version of somebody else never replaces a drawing that is not saved", async () => {
  let workflow = WORKFLOW;
  const { changes } = open("/workflows/w1", {
    "GET /api/v1/workflows/w1": () => ({ body: workflow }),
    "PUT /api/v1/workflows/w1": () => ({ status: 409, body: { error: "outdated" } }),
  });
  await user.click(await screen.findByRole("button", { name: "Handbook" }));
  await user.click(button("Remove step"));
  workflow = { ...WORKFLOW, version: 8, author: "Bob" };
  await user.click(button("Save"));
  expect(await screen.findByText("Bob has saved a new version in the meantime.")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Handbook" })).toBeNull();
  await user.click(button("Save mine"));
  expect((changes().at(-1)![1] as { version: number }).version).toBe(8);
  await user.click(button("Load the new version"));
  expect(button("Handbook")).toBeTruthy();
});

test("two steps never get the same name", async () => {
  open("/workflows/w1");
  await user.click(await screen.findByRole("button", { name: "Handbook" }));
  const name = screen.getByLabelText("Name of the step");
  await user.clear(name);
  await user.type(name, "plan");
  expect(screen.getByText("Another step has the same name.")).toBeTruthy();
  await user.tab();
  expect(name).toHaveProperty("value", "Handbook");
});

test("who may only look cannot change or start anything", async () => {
  open("/workflows/w1", { "GET /api/v1/workflows/w1": () => ({ body: { ...WORKFLOW, work: false } }) }, fakeTool());
  expect(await screen.findByText(/You can look at this workflow/)).toBeTruthy();
  for (const name of ["Save", "Start", "Settings", "Add: Agent"]) {
    expect(screen.queryAllByRole("button", { name }).filter((found) => !found.closest("[data-step]"))).toEqual([]);
  }
  await user.click(button("Plan"));
  expect(screen.getByLabelText("Task")).toHaveProperty("disabled", true);
});

test("only a saved and complete workflow starts", async () => {
  const { visited } = open("/workflows/w1", {}, fakeTool([RUN]));
  const start = () => screen.getAllByRole("button", { name: "Start" }).find((found) => !found.closest("[data-step]"))!;
  await user.click(await screen.findByRole("button", { name: "Handbook" }));
  await user.click(button("Remove step"));
  expect(start()).toHaveProperty("disabled", true);
  await user.click(button("Undo"));
  await user.click(start());
  await user.click(button("Go"));
  expect(visited).toEqual(["/workflows/w1/runs/r1"]);
  expect(await screen.findByText("Round 2 of at most 3")).toBeTruthy();
});

test("a run that waits opens at the question and passes on the answer", async () => {
  const calls: unknown[][] = [];
  open("/workflows/w1/runs/r1", {}, fakeTool([RUN], calls));
  const drawer = within(await screen.findByRole("dialog", { name: "Release" }));
  expect(drawer.getByText("Shall this go live?")).toBeTruthy();
  const back = drawer.getByRole("button", { name: "Send back" });
  expect(back).toHaveProperty("disabled", true);
  await user.type(drawer.getByLabelText("Note"), "Not on a Friday");
  await user.click(back);
  expect(calls).toEqual([["decide", "r1", "release", 1, false, "Not on a Friday"]]);
  await user.click(button("End"));
  await answer("End");
  expect(calls.at(-1)).toEqual(["cancel", "r1"]);
});

test("a run opens at the step whose agent asks", async () => {
  const records = [{ step: "code", round: 1, name: "Code", state: "running" as const, started_at: 1 }];
  open("/workflows/w1/runs/r1", {}, fakeTool([{ ...RUN, state: "running", records, asks: ["code"] }]));
  const drawer = within(await screen.findByRole("dialog", { name: "Code" }));
  expect(drawer.getByText("Reads files")).toBeTruthy();
  // In the head of the page, in the drawing and in the drawer.
  expect(screen.getAllByText("Asks you").length).toBe(3);
});

test("the run of another computer is only shown", async () => {
  open("/workflows/w1/runs/r1", {}, fakeTool());
  await screen.findByRole("dialog", { name: "Release" });
  expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
  expect(screen.queryByRole("button", { name: "End" })).toBeNull();
  await user.click(button("Close"));
  expect(screen.getByText(/belongs to another computer/)).toBeTruthy();
});

test("an earlier version comes back as a drawing", async () => {
  const { changes } = open("/workflows/w1");
  await user.click(await screen.findByRole("button", { name: "History" }));
  await user.click(button("Versions"));
  await user.click(await screen.findByRole("button", { name: /Version 6/ }));
  expect(await screen.findByText("Not saved")).toBeTruthy();
  await user.click(button("Save"));
  expect((changes()[0]![1] as { definition: Definition }).definition.max_rounds).toBe(9);
});

test("agents are written with their servers, and mistakes are shown at the field", async () => {
  const { changes } = open("/projects/x1");
  await user.click(await screen.findByRole("button", { name: "New agent" }));
  await user.type(screen.getByLabelText("Name"), "Tester");
  await user.type(screen.getByLabelText("Role"), "You test.");
  await user.click(button("Only reads"));
  await user.click(button("Add MCP server"));
  await user.type(screen.getByLabelText("Name of the server"), "files");
  await user.click(button("Save"));
  expect(screen.getByText("The command is missing.")).toBeTruthy();
  expect(changes()).toEqual([]);
  await user.type(screen.getByLabelText("Command"), "npx");
  await user.type(screen.getByLabelText("Arguments"), "-y{enter}file-server");
  await user.click(button("Save"));
  expect(changes()[0]).toEqual([
    "POST /api/v1/projects/x1/agents",
    {
      name: "Tester",
      description: "",
      definition: {
        role: "You test.",
        mode: "ask",
        model: null,
        servers: [{ name: "files", command: "npx", args: ["-y", "file-server"], env: [] }],
      },
    },
  ]);
});

test("an agent that a workflow uses stays, and the page says where", async () => {
  open("/projects/x1", {
    "DELETE /api/v1/projects/x1/agents/a1": () => ({
      status: 422,
      body: { error: "invalid", message: "", issues: [{ path: "used_by", message: WORKFLOWS.workflows[0]!.name }] },
    }),
  });
  await user.click(await screen.findByRole("button", { name: "Edit Architect" }));
  await user.click(button("Delete agent"));
  await answer("Delete agent");
  expect(await screen.findByText("Still used in: Build a feature. Remove it there first.")).toBeTruthy();
});

test("an agent gets access to the project, which then needs the name of the server", async () => {
  const { changes } = open("/projects/x1");
  await user.click(await screen.findByRole("button", { name: "New agent" }));
  await user.type(screen.getByLabelText("Name"), "Planner 2");
  await user.type(screen.getByLabelText("Role"), "You plan.");
  await user.click(button("Reads and changes"));
  await user.click(button("Add MCP server"));
  await user.type(screen.getByLabelText("Name of the server"), "project");
  await user.type(screen.getByLabelText("Command"), "npx");
  await user.click(button("Save"));
  expect(screen.getByText(/is the name of the access to the project/)).toBeTruthy();
  await user.click(button("No access"));
  await user.click(button("Save"));
  await waitFor(() => expect(changes()).toHaveLength(1));
  expect(changes()[0]![1]).not.toHaveProperty("definition.project");
});

test("the planner comes with its agents, under names that are free", async () => {
  let id = 0;
  const agents = "POST /api/v1/projects/x1/agents";
  const { visited, changes } = open("/projects/x1", {
    [agents]: () => ({ status: 201, body: { id: `new${++id}` } }),
    "GET /api/v1/projects/x1/workflows": () => ({
      body: { ...WORKFLOWS, agents: [{ ...WORKFLOWS.agents[0]!, name: "project planner" }] },
    }),
  });
  await user.click(await screen.findByRole("button", { name: "New workflow" }));
  await user.click(screen.getByRole("radio", { name: "Project planner" }));
  expect(screen.getByLabelText("Name")).toHaveProperty("value", "Project planner");
  await user.click(button("Save"));
  await waitFor(() => expect(visited).toEqual(["/workflows/x1"]));
  const [planner, assistant, workflow] = changes();
  expect(planner).toMatchObject([agents, { name: "Project planner 2", definition: { mode: "ask", project: "read" } }]);
  expect(assistant).toMatchObject([agents, { name: "Project assistant", definition: { project: "write" } }]);
  const { definition } = workflow![1] as { definition: Definition };
  expect(problemsOf(definition)).toEqual([]);
  expect(definition.steps.map((step) => "agent" in step && step.agent)).toEqual(["new1", false, "new2"]);
  expect(placeholders(definition.steps[0]!.task)).toEqual(["input", "Plan"]);
  // The plan is there where the user decides about it.
  expect(placeholders(definition.steps[1]!.task)).toEqual(["Plan"]);
  expect(placeholders(definition.steps[2]!.task)).toEqual(["Plan"]);
});

test("a template that fails leaves no agents, and an older server offers none", async () => {
  const { changes } = open("/projects/x1", {
    "POST /api/v1/projects/x1/workflows": () => ({ status: 409, body: { error: "name_taken" } }),
  });
  await user.click(await screen.findByRole("button", { name: "New workflow" }));
  await user.click(screen.getByRole("radio", { name: "Project planner" }));
  await user.click(button("Save"));
  await waitFor(() => expect(changes().filter(([key]) => key.startsWith("DELETE"))).toHaveLength(2));
  cleanup();
  open("/projects/x1", {
    "GET /api/v1/projects/x1/workflows": () => ({ body: { ...WORKFLOWS, project_access: undefined } }),
  });
  await user.click(await screen.findByRole("button", { name: "New workflow" }));
  expect(screen.queryByRole("radio", { name: "Project planner" })).toBeNull();
  // Its agents need nothing of the project.
  expect(screen.getByRole("radio", { name: "Code review" })).toBeTruthy();
});

test.each<Language>(["en", "de"])("each template is complete and has all its texts (%s)", (language) => {
  const wrapper = ({ children }: { children: ReactNode }) => <LanguageContext value={language}>{children}</LanguageContext>;
  const { result } = renderHook(useTexts, { wrapper });
  for (const template of TEMPLATES.filter((name) => name !== "empty")) {
    const definition = definitionOf(template, result.current, (role) => role);
    expect(codes(definition), template).toEqual([]);
    // A missing text shows its key.
    expect(JSON.stringify(definition), template).not.toMatch(/template\.|undefined/);
    // The first steps know what it is about.
    for (const { to } of definition.lines.filter(({ from }) => from === "start")) {
      expect(placeholders(stepOf(definition, to).task), template).toContain("input");
    }
  }
});

test("a template uses the agent of another one again until somebody changes it", async () => {
  const agents = "POST /api/v1/projects/x1/agents";
  let id = 0;
  const routes = { [agents]: () => ({ status: 201, body: { id: `new${++id}` } }) };
  const create = async (known: ProjectWorkflows["agents"]) => {
    const { changes } = open("/projects/x1", {
      ...routes,
      "GET /api/v1/projects/x1/workflows": () => ({ body: { ...WORKFLOWS, agents: known } }),
    });
    await user.click(await screen.findByRole("button", { name: "New workflow" }));
    await user.click(screen.getByRole("radio", { name: "Code review" }));
    await user.click(button("Save"));
    await waitFor(() => expect(changes().at(-1)?.[0]).toBe("POST /api/v1/projects/x1/workflows"));
    cleanup();
    return changes();
  };
  const [first] = await create([]);
  const reviewer = { ...WORKFLOWS.agents[0]!, ...(first![1] as object), id: "old" };
  const again = await create([reviewer]);
  expect(again).toHaveLength(1);
  const { definition } = again[0]![1] as { definition: Definition };
  expect(new Set(definition.steps.map((step) => "agent" in step && step.agent))).toEqual(new Set(["old"]));
  const changed = await create([{ ...reviewer, definition: { ...reviewer.definition, role: "Mine" } }]);
  expect(changed[0]).toMatchObject([agents, { name: "Reviewer 2" }]);
});

test("a trial run goes through the drawing with the user in place of the agents", async () => {
  const calls: unknown[][] = [];
  const { changes } = open("/workflows/w1", {}, fakeTool([], calls));
  await user.click(await screen.findByRole("button", { name: "Trial run" }));
  const last = () => calls.at(-1)!;
  // It waits where the user decides, and shows what each agent is told.
  await screen.findByText("Shall this go live?");
  await user.type(screen.getByLabelText("What the run starts with"), "Drafts");
  await waitFor(() => expect(last().slice(0, 4)).toEqual(["tryOut", "w1", "Drafts", []]));
  await screen.findByText(/Plan this: Drafts/);
  await user.type(screen.getAllByLabelText("Answer in its place")[0]!, "Two steps");
  await waitFor(() => expect(last()[3]).toEqual([{ step: "plan", round: 1, kind: "answer", text: "Two steps" }]));
  await user.click(button("Approve"));
  await screen.findByText("The workflow has reached its end.");
  expect(last()[3]).toContainEqual({ step: "release", round: 1, kind: "approval", approved: true, note: "" });
  await user.click(button("Decide again: Release, round 1"));
  await screen.findByText("Shall this go live?");
  await user.click(button("Start over"));
  await waitFor(() => expect(last()[3]).toEqual([]));
  await user.click(button("End trial run"));
  await screen.findByRole("button", { name: "History" });
  expect(changes()).toEqual([]);
});

test("a trial run has the drawing that is not saved, but not one with gaps", async () => {
  const calls: unknown[][] = [];
  open("/workflows/w1", {}, fakeTool([], calls));
  await user.click(await screen.findByRole("button", { name: "Undo" }).then(() => button(/^Tidy/)));
  await user.click(button("Trial run"));
  await waitFor(() => expect(calls.at(-1)?.[0]).toBe("tryOut"));
  const all = calls.at(-1)![4] as ProjectWorkflows;
  expect(all.workflows[0]!.definition).not.toEqual(DEFINITION);
  await user.click(button("End trial run"));
  await user.click(button("Add: Approval"));
  cleanup();
  // A browser has nothing that tries it out.
  forgetDrafts();
  open("/workflows/w1");
  await screen.findByRole("button", { name: "History" });
  expect(screen.queryByRole("button", { name: "Trial run" })).toBeNull();
});
