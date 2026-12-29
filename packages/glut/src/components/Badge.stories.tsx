import type { Meta, StoryObj } from "@storybook/react-vite";
import { Badge } from "./Badge.tsx";
import { FlagIcon, PeopleIcon } from "./Icon.tsx";

const meta = {
  title: "Status/Badge",
  component: Badge,
  args: { children: "stopped" },
} satisfies Meta<typeof Badge>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Neutral: Story = {};
export const Tones: Story = {
  render: () => (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
      <Badge>stopped</Badge>
      <Badge tone="ok">running</Badge>
      <Badge tone="warn">not set up</Badge>
      <Badge tone="danger">failed</Badge>
      <Badge tone="info">starting</Badge>
      <Badge tone="brand" live>
        live
      </Badge>
    </div>
  ),
};
export const Ok: Story = { args: { tone: "ok", children: "running" } };
export const Warning: Story = { args: { tone: "warn", children: "not set up" } };
export const Danger: Story = { args: { tone: "danger", children: "failed" } };
export const Info: Story = { args: { tone: "info", children: "starting" } };
export const Live: Story = { args: { tone: "brand", live: true, children: "live" } };
const STATES = ["done", "installed", "started", "running", "planned", "paused", "incomplete", "failed"] as const;
/** Common states, each with its color and icon, in the four sizes. */
export const States: Story = {
  render: () => (
    <div style={{ display: "grid", gap: 16 }}>
      {(["sm", "md", "lg", "xl"] as const).map((size) => (
        <div key={size} style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 12 }}>
          {STATES.map((state) => (
            <Badge key={state} state={state} size={size}>
              {state}
            </Badge>
          ))}
        </div>
      ))}
    </div>
  ),
};
/** A property of the content, not a state. */
export const Outline: Story = { args: { outline: true, children: "read-only" } };
/** A kind is rounder than a state and has an icon instead of the dot. */
export const Kinds: Story = {
  render: () => (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
      <Badge kind={{ accent: "blue", icon: <FlagIcon /> }}>Project</Badge>
      <Badge kind={{ accent: "magenta", icon: <PeopleIcon /> }}>Team</Badge>
      <Badge tone="ok">running</Badge>
    </div>
  ),
};
