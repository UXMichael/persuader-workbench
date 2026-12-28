import type { Meta, StoryObj } from "@storybook/react-vite";
import { Button } from "./Button.tsx";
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
/** All variants in both heights. A row uses only one of them. */
export const Sizes: Story = {
  render: () => (
    <div style={{ display: "grid", gap: 16 }}>
      {[false, true].map((small) => (
        <div key={String(small)} style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
          <Button small={small} variant="primary">
            Start import
          </Button>
          <Button small={small}>Show table</Button>
          <Button small={small} variant="ghost">
            Cancel
          </Button>
          <Button small={small} variant="danger">
            Delete import
          </Button>
        </div>
      ))}
    </div>
  ),
};
export const Disabled: Story = { args: { disabled: true, title: "An import is running" } };
