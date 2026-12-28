import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { ChangeList, type ChangeListItem } from "./ChangeList.tsx";

const items: ChangeListItem[] = [
  { name: "eu/vat.md", kind: "changed" },
  { name: "eu/customs.pdf", kind: "added" },
  { name: "old-rates.md", kind: "deleted" },
];

const meta = {
  title: "Tools/ChangeList",
  component: ChangeList,
  args: { items, selected: new Set<string>(), onSelect: () => {}, "aria-label": "Changes" },
  render: function Render(args) {
    const [selected, setSelected] = useState(new Set(args.selected));
    return (
      <div style={{ maxWidth: 480 }}>
        <ChangeList {...args} selected={selected} onSelect={setSelected} />
      </div>
    );
  },
} satisfies Meta<typeof ChangeList>;
export default meta;
type Story = StoryObj<typeof meta>;

export const AllSelected: Story = { args: { selected: new Set(items.map(({ name }) => name)) } };
export const SomeSelected: Story = { args: { selected: new Set(["eu/vat.md"]) } };
export const Disabled: Story = { args: { disabled: true } };
