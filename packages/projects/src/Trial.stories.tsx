import { FlowChart } from "@uxmichael/glut";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { chartLines, chartSteps } from "./parts/flow.tsx";
import { DraftView } from "./parts/DraftView.tsx";
import { TrialView } from "./parts/TrialView.tsx";
import { definitionOf, TEMPLATES, type Template } from "./templates.ts";
import { Demo } from "./testing.tsx";
import { DEFINITION, fakeTool, fakeTrial, PROPOSAL, WORKFLOWS } from "./testing.workflows.tsx";
import { useTexts } from "./texts.ts";

const TryOut = () => (
  <TrialView
    id="w1"
    label="Build a feature"
    definition={DEFINITION}
    all={WORKFLOWS}
    tryOut={async (_all, _workflow, input, given) => fakeTrial(input, given)}
  />
);

/** Ask for anything: the proposal is always the same. */
const Assistant = () => (
  <DraftView
    id="w1"
    label="Build a feature"
    definition={DEFINITION}
    all={WORKFLOWS}
    project="Online applications"
    draft={async () => PROPOSAL}
    ModelField={fakeTool().ModelField}
    onTake={() => {}}
  />
);

/** What a new workflow looks like that begins with a template. */
function Drawing({ template }: { template: Template }) {
  const t = useTexts();
  const definition = definitionOf(template, t, (role) => role);
  const agents = ["planner", "assistant", "architect", "developer", "reviewer", "tester", "analyst", "writer", "risks"].map(
    (id) => ({ ...WORKFLOWS.agents[0]!, id, name: t(`template.agents.${id as "planner"}.name`) }),
  );
  return (
    <div className="p-flow">
      <FlowChart
        label={t(`template.${template}.name`)}
        steps={chartSteps(definition, { agents, workflows: [] }, t)}
        lines={chartLines(definition, t)}
        value={null}
        onChange={() => {}}
      />
    </div>
  );
}

const meta = {
  title: "Pages/Workflows",
  component: Demo,
  parameters: {
    docs: {
      description: {
        component:
          "`TrialView` goes through a workflow with the user in place of the agents; the application gives `WorkflowTool.tryOut` for it. `DraftView` shows what a model proposes, which `WorkflowTool.draft` asks. Below are the templates for new workflows.",
      },
    },
  },
  argTypes: { language: { control: "inline-radio", options: ["en", "de"] } },
  args: { language: "en", path: "/" },
} satisfies Meta<typeof Demo>;
export default meta;
type Story = StoryObj<typeof meta>;

export const TrialRun: Story = { args: { children: <TryOut /> } };
export const TrialRunInGerman: Story = { args: { children: <TryOut />, language: "de" } };
export const Proposal: Story = { args: { children: <Assistant /> } };
export const ProposalInGerman: Story = { args: { children: <Assistant />, language: "de" } };
export const Templates: Story = {
  args: {
    children: (
      <div className="p-page">
        {TEMPLATES.filter((template) => template !== "empty").map((template) => (
          <Drawing key={template} template={template} />
        ))}
      </div>
    ),
  },
};
export const TemplatesInGerman: Story = { args: { ...Templates.args, language: "de" } };
