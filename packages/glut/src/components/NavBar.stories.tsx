import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { Button } from "./Button.tsx";
import { FlagIcon, PeopleIcon, SlidersIcon, TilesIcon } from "./Icon.tsx";
import { NavBar } from "./Navigation.tsx";

const meta = {
  title: "Navigation/NavBar",
  component: NavBar<string>,
  args: {
    brand: "persuader",
    label: "Main",
    items: [
      { value: "chat", label: "Chat" },
      { value: "knowledge", label: "Knowledge" },
      { value: "settings", label: "Settings" },
    ],
    value: "chat",
  },
  render: function Controlled(args) {
    const [value, setValue] = useState(args.value);
    return <NavBar {...args} value={value} onChange={setValue} />;
  },
} satisfies Meta<typeof NavBar<string>>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Links: Story = {
  args: {
    items: [
      { value: "prices", label: "Prices", href: "#prices" },
      { value: "imports", label: "Imports", href: "#imports" },
    ],
    value: "prices",
  },
};
export const WithActions: Story = { args: { children: <Button small>Open project</Button> } };
/** Many areas: icons above the words, in the colors of what the areas are about, and lines between the groups. */
export const WithIcons: Story = {
  args: {
    items: [
      { value: "home", label: "Dashboard", kind: { icon: <TilesIcon /> }, group: "home" },
      { value: "projects", label: "Projects", kind: { accent: "blue", icon: <FlagIcon /> }, group: "work" },
      { value: "teams", label: "Teams", kind: { accent: "magenta", icon: <PeopleIcon /> }, group: "work" },
      { value: "settings", label: "Settings", kind: { icon: <SlidersIcon /> }, group: "app" },
    ],
    value: "projects",
  },
};
