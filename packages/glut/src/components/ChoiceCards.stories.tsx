import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { fn } from "storybook/test";
import { Badge } from "./Badge.tsx";
import { ChoiceCards, type ChoiceCardsProps } from "./ChoiceCards.tsx";
import { BoardIcon, FlagIcon, PeopleIcon } from "./Icon.tsx";

const OPTIONS = [
  { value: "empty", title: "Empty", detail: "You begin with nothing." },
  { value: "shop", title: "Web shop", detail: "Pages for products, a basket and a checkout, with a few examples to change." },
  { value: "blog", title: "Blog", detail: "One page per article." },
];

function Example(props: ChoiceCardsProps<string>) {
  const [value, setValue] = useState(props.value);
  return (
    <ChoiceCards
      {...props}
      value={value}
      onChange={(next) => {
        setValue(next);
        props.onChange(next);
      }}
    />
  );
}

const meta = {
  title: "Forms/ChoiceCards",
  component: ChoiceCards<string>,
  args: { label: "Begin with", options: OPTIONS, value: "empty", onChange: fn() },
  render: (args) => <Example {...args} />,
} satisfies Meta<typeof ChoiceCards<string>>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const NothingChosen: Story = { args: { value: null } };
/** With color and icon of what would be created, and an option that is not there at the moment. */
export const Kinds: Story = {
  args: {
    options: [
      { value: "project", title: "Project", detail: "With milestones and boards.", kind: { accent: "blue", icon: <FlagIcon /> } },
      { value: "board", title: "Board", detail: "Only work items.", kind: { accent: "petrol", icon: <BoardIcon /> }, badge: <Badge outline>Often</Badge> },
      { value: "team", title: "Team", detail: "Needs an administrator.", kind: { accent: "magenta", icon: <PeopleIcon /> }, disabled: true },
    ],
    value: "board",
  },
};
