import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { FormCard } from "./FormCard.tsx";

const meta = {
  title: "Forms/FormCard",
  component: FormCard,
  args: {
    label: "Question",
    title: "How shall the release go on?",
    kind: "Question",
    tone: "info",
    parts: [
      { type: "text", text: "All tests pass. Two old browsers are left that would need more work." },
      { type: "stat", label: "Visits with old browsers", value: "3.1 %", note: "last 30 days" },
      { type: "stat", label: "Work", value: "4 days" },
      {
        type: "choice",
        id: "browsers",
        label: "Which browsers do we support?",
        required: true,
        options: [
          { value: "new", label: "Only current ones" },
          { value: "all", label: "The old ones, too" },
        ],
      },
      { type: "day", id: "day", label: "Day of the release", value: "2027-03-31", required: true },
      { type: "check", id: "mail", label: "Send a mail to all customers", value: true },
      { type: "lines", id: "note", label: "Anything else?", placeholder: "Such as texts for the mail" },
    ],
    onSubmit: fn(),
    onDismiss: fn(),
  },
} satisfies Meta<typeof FormCard>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
/** A chart helps to decide. */
export const Chart: Story = {
  args: {
    title: "Which page do we improve first?",
    parts: [
      {
        type: "chart",
        label: "Seconds until the page is there",
        bars: [
          { label: "Start", value: 1.2 },
          { label: "Search", value: 4.8 },
          { label: "Product", value: 2.1 },
          { label: "Checkout", value: 3.4 },
        ],
      },
      {
        type: "choice",
        id: "page",
        label: "Page",
        value: ["search"],
        options: [
          { value: "search", label: "Search" },
          { value: "checkout", label: "Checkout" },
        ],
      },
      { type: "number", id: "goal", label: "Goal in seconds", placeholder: "1.5", required: true },
    ],
  },
};
/** A long list opens; several options can be chosen at once. */
export const Choices: Story = {
  args: {
    title: "Who works on it?",
    parts: [
      {
        type: "choice",
        id: "country",
        label: "Country",
        required: true,
        options: ["Austria", "Belgium", "Denmark", "France", "Germany", "Italy", "Poland", "Spain"].map((label) => ({ value: label, label })),
      },
      {
        type: "choice",
        id: "roles",
        label: "Roles",
        multiple: true,
        options: ["Design", "Development", "Test"].map((label) => ({ value: label, label })),
      },
      { type: "line", id: "name", label: "Name of the team" },
    ],
  },
};
