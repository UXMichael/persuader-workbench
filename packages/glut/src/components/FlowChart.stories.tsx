import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { Badge } from "./Badge.tsx";
import { Button } from "./Button.tsx";
import { arrangeFlow } from "./flow.ts";
import { FlowChart, type FlowLine, type FlowSelection, type FlowStep } from "./FlowChart.tsx";
import { DecisionIcon, PersonIcon, PlayIcon, TilesIcon } from "./Icon.tsx";
import type { KindMark } from "./Emblem.tsx";

const work: KindMark = { accent: "blue", icon: <TilesIcon /> };
const decision: KindMark = { accent: "petrol", icon: <DecisionIcon /> };
const person: KindMark = { accent: "magenta", icon: <PersonIcon />, round: true };

const steps: FlowStep[] = [
  { id: "start", title: "Start", x: 40, y: 214, point: true, kind: { accent: "slate", icon: <PlayIcon />, round: true } },
  { id: "order", title: "Check the order", detail: "By the office", x: 232, y: 188, kind: work, badge: <Badge state="done">Done</Badge> },
  { id: "pack", title: "Pack the goods", detail: "In the warehouse", x: 552, y: 80, kind: work, badge: <Badge state="running">Running</Badge> },
  { id: "bill", title: "Write the invoice", detail: "By the program", x: 552, y: 296, kind: work, badge: <Badge state="done">Done</Badge> },
  { id: "complete", title: "Complete?", detail: "2 ways", x: 872, y: 188, kind: decision },
  { id: "release", title: "Release", detail: "By the manager", x: 1192, y: 188, kind: person },
];
const lines: FlowLine[] = [
  { id: "1", from: "start", to: "order", tone: "done" },
  { id: "2", from: "order", to: "pack", tone: "done" },
  { id: "3", from: "order", to: "bill", tone: "done" },
  { id: "4", from: "pack", to: "complete" },
  { id: "5", from: "bill", to: "complete" },
  { id: "6", from: "complete", to: "release", label: "Yes" },
  { id: "7", from: "complete", to: "order", label: "No, back to the office" },
];

const meta = {
  title: "Tools/FlowChart",
  component: FlowChart,
  args: { label: "Orders", steps, lines, value: { step: "pack" }, onChange: () => {} },
  render: function Controlled(args) {
    const [value, setValue] = useState<FlowSelection>(args.value);
    const [steps, setSteps] = useState([...args.steps]);
    const [lines, setLines] = useState([...args.lines]);
    const arrange = () => {
      const places = arrangeFlow(steps, lines);
      setSteps(steps.map((step) => ({ ...step, ...places.get(step.id) })));
    };
    return (
      <div style={{ display: "grid", height: 520 }}>
        <FlowChart
          {...args}
          steps={steps}
          lines={lines}
          value={value}
          onChange={setValue}
          onMove={(id, x, y) => setSteps(steps.map((step) => (step.id === id ? { ...step, x, y } : step)))}
          onConnect={(from, to) => setLines([...lines, { id: `${from}-${to}`, from, to }])}
          onRemove={(what) => {
            if ("line" in what) return setLines(lines.filter(({ id }) => id !== what.line));
            setSteps(steps.filter(({ id }) => id !== what.step));
            setLines(lines.filter(({ from, to }) => from !== what.step && to !== what.step));
          }}
          toolbar={
            <Button small onClick={arrange}>
              Tidy up
            </Button>
          }
        />
      </div>
    );
  },
} satisfies Meta<typeof FlowChart>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Drag the steps, and draw lines from the points at their right edges. */
export const Default: Story = {};
/** Without `onMove`, `onConnect` and `onRemove`, for example for something that is over. */
export const ReadOnly: Story = {
  render: (args) => (
    <div style={{ display: "grid", height: 520 }}>
      <FlowChart {...args} />
    </div>
  ),
};
export const WithProblems: Story = {
  args: {
    value: { line: "6" },
    steps: steps.map((step) => (step.id === "release" ? { ...step, badge: undefined, problem: "Nobody is chosen" } : step)),
    lines: lines.map((line) => (line.id === "4" ? { ...line, tone: "danger" as const } : line)),
  },
};
