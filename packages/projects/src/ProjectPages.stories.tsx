import type { Meta, StoryObj } from "@storybook/react-vite";
import { fakeTool, RUN } from "./testing.workflows.tsx";
import { BOARD, BOB, Demo, HANDBOOK, OVERVIEW, PROJECT_DETAILS } from "./testing.tsx";

const meta = {
  title: "Pages/Project management",
  component: Demo,
  parameters: {
    docs: { description: { component: "All pages with a made-up server. Links work, changes are not kept." } },
  },
  argTypes: { language: { control: "inline-radio", options: ["en", "de"] } },
  args: { language: "en" },
} satisfies Meta<typeof Demo>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Portfolios: Story = { args: { path: "/portfolios" } };
export const PortfoliosInGerman: Story = { args: { path: "/portfolios", language: "de" } };
export const NoPortfolios: Story = {
  args: {
    path: "/portfolios",
    routes: {
      "GET /api/v1/units": () => ({
        body: { ...OVERVIEW, organisation: { ...OVERVIEW.organisation, roles: [] }, units: [] },
      }),
    },
  },
};
export const Portfolio: Story = { args: { path: "/portfolios/f1" } };
export const Programme: Story = { args: { path: "/portfolios/g1" } };
export const Projects: Story = { args: { path: "/projects" } };
export const Project: Story = { args: { path: "/projects/x1" } };
export const Documents: Story = { args: { path: "/projects/x1/documents" } };
export const Roles: Story = { args: { path: "/projects/x1/roles" } };
export const History: Story = { args: { path: "/projects/x1/history" } };
export const Document: Story = { args: { path: "/projects/x1/documents/project_handbook" } };
export const DocumentWithNewerVersion: Story = {
  args: {
    path: "/projects/x1/documents/project_handbook",
    routes: {
      "GET /api/v1/units/x1/documents/project_handbook": () => ({
        body: {
          ...HANDBOOK,
          approved_content: "## Approach\nThe team works in iterations of four weeks.",
          document: { ...PROJECT_DETAILS.documents[0]!.document!, state: "draft", version: 3 },
        },
      }),
    },
  },
};
export const NewDocument: Story = { args: { path: "/projects/x1/documents/project_work_plan" } };
export const Board: Story = { args: { path: "/boards/b1" } };
/** Somebody who only has a role in the portfolio looks at the board. */
export const BoardToLookAt: Story = {
  args: {
    path: "/boards/b1",
    me: BOB,
    routes: { "GET /api/v1/boards/b1": () => ({ body: { ...BOARD, manage: false, work: false } }) },
  },
};
export const Teams: Story = { args: { path: "/teams" } };

export const Workflow: Story = { args: { path: "/workflows/w1", workflows: fakeTool() } };
export const WorkflowInGerman: Story = { args: { ...Workflow.args, language: "de" } };
/** As the server shows it, which runs nothing. */
export const WorkflowWithoutTool: Story = { args: { path: "/workflows/w1" } };
export const WorkflowRun: Story = {
  args: { path: "/workflows/w1/runs/r1", workflows: fakeTool([RUN]) },
};
export const WorkflowRunElsewhere: Story = { args: { path: "/workflows/w1/runs/r1", language: "de" } };
