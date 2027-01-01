import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { fn } from "storybook/test";
import { WeekdayPicker, type WeekdayPickerProps } from "./WeekdayPicker.tsx";

function Example(props: WeekdayPickerProps) {
  const [value, setValue] = useState(props.value);
  return (
    <WeekdayPicker
      {...props}
      value={value}
      onChange={(days) => {
        setValue(days);
        props.onChange(days);
      }}
    />
  );
}

const meta = {
  title: "Forms/WeekdayPicker",
  component: WeekdayPicker,
  args: { label: "Repeat on", value: [1, 2, 3, 4, 5], language: "en", onChange: fn() },
  render: (args) => <Example {...args} />,
} satisfies Meta<typeof WeekdayPicker>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const German: Story = { args: { label: "Wiederholen am", language: "de", hint: "Mindestens ein Tag." } };
export const NothingChosen: Story = { args: { value: [], error: "Choose at least one day." } };
export const Disabled: Story = { args: { disabled: true } };
