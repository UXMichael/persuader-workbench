import type { Meta, StoryObj } from "@storybook/react-vite";
import { ArrowLeftIcon, FlagIcon } from "./Icon.tsx";
import { TextLink } from "./TextLink.tsx";

const meta = {
  title: "Navigation/TextLink",
  component: TextLink,
  args: { children: "Citizen portal" },
} satisfies Meta<typeof TextLink>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Plain: Story = {};
export const OfAKind: Story = { args: { accent: "blue", icon: <FlagIcon /> } };
export const Back: Story = { args: { icon: <ArrowLeftIcon />, children: "All projects" } };
