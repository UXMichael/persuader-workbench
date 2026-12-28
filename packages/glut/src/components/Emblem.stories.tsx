import type { Meta, StoryObj } from "@storybook/react-vite";
import { ACCENTS } from "../accent.ts";
import { Emblem } from "./Emblem.tsx";
import { AgentIcon, BoardIcon, BookIcon, FlagIcon, FolderIcon, LayersIcon, PeopleIcon } from "./Icon.tsx";

const meta = {
  title: "Status/Emblem",
  component: Emblem,
  args: { accent: "blue", icon: <FlagIcon /> },
} satisfies Meta<typeof Emblem>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Square: Story = {};
export const Round: Story = { args: { accent: "magenta", icon: <PeopleIcon />, round: true } };
export const Small: Story = { args: { small: true } };

const ICONS = {
  ember: <AgentIcon />,
  petrol: <BoardIcon />,
  blue: <FlagIcon />,
  violet: <LayersIcon />,
  magenta: <PeopleIcon />,
  olive: <FolderIcon />,
  slate: <BookIcon />,
};
/** Each kind keeps its color, icon and shape everywhere. */
export const Kinds: Story = {
  render: () => (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 16 }}>
      {ACCENTS.map((accent) => (
        <div key={accent} className="caption" style={{ display: "grid", justifyItems: "center", gap: 4 }}>
          <Emblem accent={accent} icon={ICONS[accent]} round={accent === "ember" || accent === "magenta"} />
          {accent}
        </div>
      ))}
    </div>
  ),
};
