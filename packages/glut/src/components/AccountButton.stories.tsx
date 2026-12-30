import type { Meta, StoryObj } from "@storybook/react-vite";
import { AccountButton } from "./AccountButton.tsx";
import { LanguageSelect } from "./LanguageSelect.tsx";
import { NavBar } from "./Navigation.tsx";

const meta = {
  title: "Navigation/AccountButton",
  component: AccountButton,
  args: { name: "Ada Lovelace", label: "Signed in as Ada Lovelace at example.com" },
} satisfies Meta<typeof AccountButton>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const SignedOut: Story = { args: { name: "Not signed in", label: "Not signed in at example.com", off: true } };
/** A long name is cut; the tooltip has all of it. */
export const LongName: Story = {
  args: { name: "Maximiliane von Hohenstein-Wiesengrund", label: "Signed in as Maximiliane von Hohenstein-Wiesengrund" },
};
/** At the right end of the bar at the top, next to the language. */
export const InNavBar: Story = {
  render: (args) => (
    <NavBar brand="App" label="Main" items={[{ value: "home", label: "Home" }]} value="home">
      <LanguageSelect
        label="Language"
        short="EN"
        value="en"
        options={[{ value: "en", label: "English", lang: "en" }]}
        onChange={() => {}}
      />
      <AccountButton {...args} />
    </NavBar>
  ),
};
