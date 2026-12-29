import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { fn } from "storybook/test";
import { Notice } from "./Notice.tsx";
import { ChecklistArt, FlagArt, FoldersArt, PeopleArt, PixelArt } from "./PixelArt.tsx";
import { Workbench, WorkbenchIcon, WorkbenchIcons, WorkbenchWindow } from "./Workbench.tsx";

const FLOPPY = [
  "####################",
  "#**#oooooooooooo#**#",
  "#**#oooooooooooo#**#",
  "#**#oo########oo#**#",
  "#**#oooooooooooo#**#",
  "#**##############**#",
  "#******************#",
  "#****##########****#",
  "#****#oooo##oo#****#",
  "#****#oooo##oo#****#",
  "#****#oooooooo#****#",
  "####################",
];

const meta = {
  title: "Navigation/Workbench",
  component: Workbench,
  subcomponents: { WorkbenchIcons, WorkbenchIcon, WorkbenchWindow, PixelArt },
  args: { title: "Office Workbench", detail: "Ada at office.example.com" },
  decorators: [
    (Story) => (
      <div style={{ display: "grid", height: 480 }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Workbench>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Icons: Story = {
  args: {
    children: (
      <WorkbenchIcons>
        <WorkbenchIcon label="ToDo" detail="3 open" picture={<ChecklistArt />} onOpen={fn()} />
        <WorkbenchIcon label="My Team" detail="2 boards" picture={<PeopleArt />} onOpen={fn()} />
        <WorkbenchIcon label="Portfolios" picture={<FoldersArt />} onOpen={fn()} />
        <WorkbenchIcon label="Projects" picture={<FlagArt />} onOpen={fn()} />
        <WorkbenchIcon label="Archive" picture={<PixelArt rows={FLOPPY} />} onOpen={fn()} />
      </WorkbenchIcons>
    ),
  },
};

export const Window: Story = {
  args: {
    children: (
      <WorkbenchWindow title="ToDo" onClose={fn()}>
        {Array.from({ length: 20 }, (_, index) => (
          <p key={index}>Line {index + 1}: what does not fit scrolls inside the window.</p>
        ))}
      </WorkbenchWindow>
    ),
  },
};

export const Message: Story = {
  args: {
    children: (
      <WorkbenchWindow title="Connection">
        <Notice kind="info" title="Nobody is signed in." />
      </WorkbenchWindow>
    ),
  },
};

/** An icon opens a window, its gadget leads back. */
export const Working: Story = {
  render: function Desk(args) {
    const [open, setOpen] = useState(false);
    return (
      <Workbench {...args}>
        {open ? (
          <WorkbenchWindow title="ToDo" onClose={() => setOpen(false)}>
            Nothing to do.
          </WorkbenchWindow>
        ) : (
          <WorkbenchIcons>
            <WorkbenchIcon label="ToDo" picture={<ChecklistArt />} onOpen={() => setOpen(true)} />
          </WorkbenchIcons>
        )}
      </Workbench>
    );
  },
};
