import type { Meta, StoryObj } from "@storybook/react-vite";
import { RunsPage } from "./pages/RunsPage.tsx";
import { RunList } from "./parts/RunList.tsx";
import { Demo } from "./testing.tsx";
import { CHECKOUT_ROUTES, fakeTool, RUN, RUNNER_ROUTES, SCHEDULE_ROUTES, WORKFLOW_ROUTES } from "./testing.workflows.tsx";

const meta = {
  title: "Pages/Runs",
  component: Demo,
  parameters: {
    docs: {
      description: {
        component:
          "`RunsPage` starts the workflows of all projects and shows their last runs; it has no address in `ProjectPages`. With a runner for a project it also shows the runs on the server and what they ask the user. `RunList` shows runs that an application knows and stops them, also without a server.",
      },
    },
  },
  argTypes: { language: { control: "inline-radio", options: ["en", "de"] } },
  args: { language: "en", path: "/", routes: WORKFLOW_ROUTES, workflows: fakeTool() },
} satisfies Meta<typeof Demo>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Overview: Story = { args: { children: <RunsPage /> } };
export const OverviewInGerman: Story = { args: { children: <RunsPage />, language: "de" } };
/** A runner beside the server works off runs, and their questions come to this page. */
export const WithRunner: Story = { args: { children: <RunsPage />, routes: { ...WORKFLOW_ROUTES, ...RUNNER_ROUTES } } };
export const WithRunnerInGerman: Story = { args: { ...WithRunner.args, language: "de" } };
/** Without an application that runs agents, as in a browser. */
export const RunOnRunner: Story = {
  args: { path: "/workflows/w3/runs/s1", routes: { ...WORKFLOW_ROUTES, ...RUNNER_ROUTES }, workflows: undefined },
};
/** Workflows that start by themselves; the page of a workflow makes them. */
export const WithSchedules: Story = {
  args: { children: <RunsPage />, routes: { ...WORKFLOW_ROUTES, ...SCHEDULE_ROUTES } },
};
export const WithSchedulesInGerman: Story = { args: { ...WithSchedules.args, language: "de" } };
export const NoProjects: Story = {
  args: { children: <RunsPage />, routes: { "GET /api/v1/projects": () => ({ body: [] }) } },
};

const code = { step: "code", round: 1, name: "Code", state: "running" as const, started_at: 0 };
export const Open: Story = {
  args: {
    children: (
      <RunList
        label="On this computer"
        tool={fakeTool()}
        runs={[
          { run: { ...RUN, id: "1" }, name: "Build a feature", onOpen: () => {} },
          { run: { ...RUN, id: "2", state: "running", records: [code] }, name: "Build a feature", onOpen: () => {} },
          { run: { ...RUN, id: "3", state: "running", records: [code], asks: ["code"] }, name: "Fix a bug" },
          {
            run: { ...RUN, id: "4", state: "failed", records: [{ ...code, state: "failed", message: "The model does not answer." }] },
            name: "Fix a bug",
            place: "other.example.com",
          },
        ]}
      />
    ),
  },
};

/** A run whose agents have changed files: the branch is the result. */
export const WithBranch: Story = {
  args: { path: "/workflows/w1/runs/r1", routes: { ...WORKFLOW_ROUTES, ...CHECKOUT_ROUTES }, workflows: undefined },
};
