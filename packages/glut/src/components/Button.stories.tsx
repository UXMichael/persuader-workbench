import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { Button } from "./Button.tsx";
import { FieldError } from "./Field.tsx";
import { PlusIcon, TrashIcon } from "./Icon.tsx";

const meta = {
  title: "Actions/Button",
  component: Button,
  args: { children: "Start import" },
} satisfies Meta<typeof Button>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Secondary: Story = {};
export const Primary: Story = { args: { variant: "primary" } };
export const Ghost: Story = { args: { variant: "ghost" } };
export const Danger: Story = { args: { variant: "danger", children: "Delete import" } };
export const Small: Story = { args: { small: true } };
/** The shape says what happens: a pill starts something, soft corners change or open it, sharp ones remove or end it. */
export const Purposes: Story = {
  render: () => (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
      <Button purpose="start" variant="primary" icon={<PlusIcon />}>
        New import
      </Button>
      <Button purpose="start" icon={<PlusIcon />}>
        Add column
      </Button>
      <Button variant="primary">Save</Button>
      <Button>Edit</Button>
      <Button variant="ghost">Cancel</Button>
      <Button purpose="remove" variant="ghost" icon={<TrashIcon />}>
        Remove
      </Button>
      <Button variant="danger">Delete import</Button>
    </div>
  ),
};
/** All variants in all heights. A row uses only one of them. */
export const Sizes: Story = {
  render: () => (
    <div style={{ display: "grid", gap: 16 }}>
      {(["sm", "md", "lg", "xl"] as const).map((size) => (
        <div key={size} style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
          <Button size={size} variant="primary">
            Start import
          </Button>
          <Button size={size}>Show table</Button>
          <Button size={size} variant="ghost">
            Cancel
          </Button>
          <Button size={size} variant="danger">
            Delete import
          </Button>
        </div>
      ))}
    </div>
  ),
};
/** What follows a click. Hover, press or tab to the first button to see its other states. */
export const States: Story = {
  render: () => (
    <div style={{ display: "grid", gap: 16 }}>
      {(["sm", "md", "lg", "xl"] as const).map((size) => (
        <div key={size} style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
          <Button size={size} variant="primary">
            Start import
          </Button>
          <Button size={size} variant="primary" state="loading">
            Importing …
          </Button>
          <Button size={size} variant="primary" state="success">
            Imported
          </Button>
          <Button size={size} variant="primary" state="error">
            Try again
          </Button>
          <Button size={size} aria-pressed>
            Only favorites
          </Button>
          <Button size={size} variant="primary" disabled title="An import is running">
            Start import
          </Button>
        </div>
      ))}
    </div>
  ),
};
const TEXTS = { idle: "Start import", loading: "Running …", error: "Try again", success: "Imported" };
/** The first try fails, the second one succeeds. The width and the focus stay. */
export const Flow: Story = {
  render: function Flow() {
    const [state, setState] = useState<keyof typeof TEXTS>("idle");
    const run = () => {
      const result = state === "error" ? "success" : "error";
      setState("loading");
      setTimeout(() => setState(result), 1500);
      if (result === "success") setTimeout(() => setState("idle"), 3500);
    };
    return (
      <div style={{ display: "grid", justifyItems: "start", gap: 8 }}>
        <Button variant="primary" state={state === "idle" ? undefined : state} onClick={run}>
          {TEXTS[state]}
        </Button>
        <span role="status">{state === "error" && <FieldError id="import-error">The source does not answer. Check the connection.</FieldError>}</span>
      </div>
    );
  },
};
export const Disabled: Story = { args: { disabled: true, title: "An import is running" } };
