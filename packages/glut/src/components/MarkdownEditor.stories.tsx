import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { Field } from "./Field.tsx";
import { MarkdownEditor } from "./MarkdownEditor.tsx";

const TEXT = "## Goal\n\nApplicants can **pause** and go on later.\n\n- [ ] The draft is saved\n- [ ] It opens again";

const meta = {
  title: "Forms/MarkdownEditor",
  component: MarkdownEditor,
  args: {
    id: "text",
    "aria-describedby": undefined,
    "aria-invalid": undefined,
    value: TEXT,
    rows: 8,
    onChange: () => {},
    // The application draws the text, for example with react-markdown.
    preview: (text) => <pre style={{ margin: 0, whiteSpace: "pre-wrap", font: "inherit" }}>{text}</pre>,
  },
  render: function Controlled(args) {
    const [value, setValue] = useState(args.value);
    return (
      <div style={{ maxWidth: 560 }}>
        <Field label="Description" hint="Markdown">
          {(control) => <MarkdownEditor {...args} {...control} value={value} onChange={setValue} />}
        </Field>
      </div>
    );
  },
} satisfies Meta<typeof MarkdownEditor>;
export default meta;
type Story = StoryObj<typeof meta>;

/** A text that is there is shown first. */
export const Preview: Story = {};
export const Write: Story = { args: { start: "write" } };
/** Writing begins at once. */
export const Empty: Story = { args: { value: "", placeholder: "What should be possible afterwards?" } };
export const ReadOnly: Story = { args: { readOnly: true } };
