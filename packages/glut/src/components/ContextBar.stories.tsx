import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { Badge } from "./Badge.tsx";
import { Button } from "./Button.tsx";
import { ContextBar, NavBar } from "./Navigation.tsx";

const meta = {
  title: "Navigation/ContextBar",
  component: ContextBar<string>,
  args: {
    title: "webshop",
    label: "Areas of webshop",
    items: [
      { value: "chat", label: "Chat" },
      { value: "boards", label: "Boards" },
      { value: "knowledge", label: "Knowledge" },
    ],
    value: "chat",
  },
  render: function Controlled(args) {
    const [value, setValue] = useState(args.value);
    return <ContextBar {...args} value={value} onChange={setValue} />;
  },
} satisfies Meta<typeof ContextBar<string>>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const WithProjectAndActions: Story = {
  args: {
    detail: "Online applications",
    children: (
      <>
        <Badge tone="ok">Set up</Badge>
        <Button small>Open workspace</Button>
      </>
    ),
  },
};
export const NothingOpen: Story = {
  args: { title: "No workspace open", items: [], children: <Button small>Open workspace</Button> },
};
export const BelowTheNavBar: Story = {
  render: (args) => (
    <>
      <NavBar
        brand="persuader"
        label="Main"
        items={[
          { value: "projects", label: "Projects" },
          { value: "workspaces", label: "Workspaces" },
        ]}
        value={null}
      />
      <ContextBar {...args} />
    </>
  ),
};
