import type { Meta, StoryObj } from "@storybook/react-vite";
import { ShareBar, StepBar } from "./ShareBar.tsx";

const meta = {
  title: "Data/ShareBar",
  component: ShareBar,
  args: {
    parts: [
      { label: "Backlog", value: 6 },
      { label: "Ready", value: 2, tone: "info" },
      { label: "In progress", value: 3, tone: "brand" },
      { label: "Review", value: 1, tone: "warn" },
      { label: "Done", value: 8, tone: "ok" },
    ],
  },
} satisfies Meta<typeof ShareBar>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Work: Story = {};
/** For a few fixed steps, such as the phases of a project. */
export const Steps: Story = { render: () => <StepBar label="Planning · phase 2 of 4" steps={4} current={1} /> };
