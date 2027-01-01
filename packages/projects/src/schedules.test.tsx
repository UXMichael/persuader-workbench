import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { forgetKept } from "./hooks.ts";
import { RunsPage } from "./pages/RunsPage.tsx";
import { Demo, type Routes } from "./testing.tsx";
import { SCHEDULE_ROUTES, SCHEDULES, WORKFLOW_ROUTES, WORKFLOWS } from "./testing.workflows.tsx";

const user = userEvent.setup();
afterEach(() => {
  cleanup();
  forgetKept();
});

const POSTS = [
  "POST workflows/w1/schedules",
  "PUT schedules/h1",
  "DELETE schedules/h2",
  "POST schedules/h1/pause",
  "POST schedules/h3/resume",
];

async function open(path: string, routes: Routes = {}) {
  const sent: [string, unknown][] = [];
  const answers = POSTS.map((name) => [
    name.replace(" ", " /api/v1/"),
    (body: unknown) => {
      sent.push([name, body]);
      return { body: { id: "h9" } };
    },
  ]);
  render(
    <Demo path={path} routes={{ ...WORKFLOW_ROUTES, ...SCHEDULE_ROUTES, ...Object.fromEntries(answers), ...routes }}>
      {path === "/" ? <RunsPage /> : undefined}
    </Demo>,
  );
  return sent;
}
const schedules = async () => within(await screen.findByRole("list", { name: "Schedules" }));
/** The page has a button to save the drawing, too. */
const save = async () => user.click(screen.getAllByRole("button", { name: "Save" }).at(-1)!);

test("a workflow gets a schedule with days, a time and a time zone", async () => {
  const sent = await open("/workflows/w1");
  await user.click(await screen.findByRole("button", { name: "Schedules (3)" }));
  await user.click(screen.getByRole("button", { name: "New schedule" }));
  for (const day of ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"]) {
    await user.click(screen.getByRole("checkbox", { name: day }));
  }
  await save();
  expect(screen.getByText("Choose at least one day.")).toBeTruthy();
  expect(sent).toEqual([]);
  await user.click(screen.getByRole("checkbox", { name: "Sunday" }));
  await user.clear(screen.getByLabelText("Time"));
  await user.type(screen.getByLabelText("Time"), "06:15");
  await user.type(screen.getByLabelText("What is it about?"), "News");
  await save();
  const time_zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const draft = { version: 7, task: "News", days: [7], time: "06:15", time_zone };
  await waitFor(() => expect(sent).toEqual([["POST workflows/w1/schedules", draft]]));
  expect(await screen.findByRole("button", { name: "New schedule" })).toBeTruthy();
});

test("only their own schedules are changed, and a change does not take over a new workflow", async () => {
  const sent = await open("/workflows/w1");
  await user.click(await screen.findByRole("button", { name: "Schedules (3)" }));
  const list = await schedules();
  expect(list.queryByRole("button", { name: "Edit: Sat, 18:00" })).toBeNull();
  await user.click(list.getByRole("button", { name: "Edit: Mon–Fri, 07:30" }));
  await user.click(screen.getByRole("checkbox", { name: "Monday" }));
  await save();
  const { task, time, time_zone } = SCHEDULES[0]!;
  const same = { task, time, time_zone };
  await waitFor(() => expect(sent).toEqual([["PUT schedules/h1", { ...same, days: [2, 3, 4, 5] }]]));
  await user.click(await screen.findByRole("button", { name: "Take over the new one" }));
  await waitFor(() => expect(sent[1]).toEqual(["PUT schedules/h1", { ...same, days: [1, 2, 3, 4, 5], version: 7 }]));
});

test("the overview has the schedules of all projects, and leads can stop those of others", async () => {
  const sent = await open("/");
  const list = await schedules();
  expect(list.getByText(/^The last time was left out/)).toBeTruthy();
  expect(list.getByText("Paused: Ada Lovelace may not work in the project any more.")).toBeTruthy();
  expect(list.queryByRole("button", { name: "Take over the new one" })).toBeNull();
  await user.click(list.getByRole("button", { name: "Pause: Build a feature, Mon–Fri, 07:30" }));
  await user.click(list.getByRole("button", { name: "Continue: Build a feature, Mon, Wed, 07:30" }));
  await user.click(list.getByRole("button", { name: "Delete: Build a feature, Sat, 18:00" }));
  const yes = list.getByRole("button", { name: "Delete" });
  await waitFor(() => expect(yes).toHaveProperty("disabled", false));
  await user.click(yes);
  await waitFor(() =>
    expect(sent.map(([name]) => name)).toEqual(["POST schedules/h1/pause", "POST schedules/h3/resume", "DELETE schedules/h2"]),
  );
});

test("an older server and a project without a runner offer no schedules", async () => {
  const project = { ...WORKFLOWS, runners: [{ id: "n1", name: "office", online: true }] };
  for (const body of [project, { ...project, runners: [], schedules: [] }]) {
    await open("/workflows/w1", { "GET /api/v1/projects/x1/workflows": () => ({ body }) });
    expect(await screen.findByRole("button", { name: "Settings" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Schedules" })).toBeNull();
    cleanup();
  }
});
