import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { LanguageSelect } from "./LanguageSelect.tsx";
import { NavBar } from "./Navigation.tsx";

const meta = {
  title: "Navigation/LanguageSelect",
  component: LanguageSelect,
  args: {
    label: "Language",
    short: "EN",
    value: "en",
    options: [
      { value: "system", label: "Like the system (English)" },
      { value: "en", label: "English", lang: "en" },
      { value: "de", label: "Deutsch", lang: "de" },
    ],
    onChange: () => {},
  },
  render: function Controlled(args) {
    const [value, setValue] = useState(args.value);
    return (
      <LanguageSelect {...args} value={value} short={value === "de" ? "DE" : "EN"} onChange={setValue} />
    );
  },
} satisfies Meta<typeof LanguageSelect>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Disabled: Story = { args: { disabled: true } };
/** At the right end of the bar at the top. */
export const InNavBar: Story = {
  render: (args) => (
    <NavBar
      brand="App"
      label="Main"
      items={[
        { value: "home", label: "Home" },
        { value: "settings", label: "Settings" },
      ]}
      value="home"
    >
      <LanguageSelect {...args} />
    </NavBar>
  ),
};
