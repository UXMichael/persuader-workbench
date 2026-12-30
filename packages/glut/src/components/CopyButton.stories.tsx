import type { Meta, StoryObj } from "@storybook/react-vite";
import { CodeBlock } from "./CodeBlock.tsx";
import { CopyButton } from "./CopyButton.tsx";

const meta = {
  title: "Actions/CopyButton",
  component: CopyButton,
  args: { text: "pnpm install", children: "Copy", copied: "Copied", failed: "Not allowed" },
} satisfies Meta<typeof CopyButton>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Playground: Story = {};
export const BelowAText: Story = {
  args: { small: true },
  render: (args) => (
    <div style={{ display: "grid", justifyItems: "start", gap: 8, maxWidth: 440 }}>
      <CodeBlock>{args.text}</CodeBlock>
      <CopyButton {...args} />
    </div>
  ),
};
