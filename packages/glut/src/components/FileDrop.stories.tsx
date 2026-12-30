import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { FileDrop } from "./FileDrop.tsx";
import { FileList, FileName } from "./FileList.tsx";

const meta = {
  title: "Forms/FileDrop",
  component: FileDrop,
  args: { children: "Add files", hint: "or drop them here, up to 10 MB each", onFiles: () => {} },
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 440 }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof FileDrop>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Playground: Story = {
  render: function Playground(args) {
    const [names, setNames] = useState<string[]>([]);
    return (
      <>
        <FileList>
          {names.map((name, index) => (
            <li key={index}>
              <FileName name={name} />
            </li>
          ))}
        </FileList>
        <FileDrop {...args} onFiles={(files) => setNames([...names, ...files.map(({ name }) => name)])} />
      </>
    );
  },
};
export const Busy: Story = { args: { busy: true, children: "Adding …" } };
export const Disabled: Story = { args: { disabled: true } };
