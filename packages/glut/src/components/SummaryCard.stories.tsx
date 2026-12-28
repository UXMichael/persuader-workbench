import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { Badge } from "./Badge.tsx";
import { BoardIcon, FlagIcon, LayersIcon, PeopleIcon } from "./Icon.tsx";
import { ShareBar, StepBar } from "./ShareBar.tsx";
import { SummaryCard, SummaryGrid } from "./SummaryCard.tsx";

const meta = {
  title: "Data/SummaryCard",
  component: SummaryCard,
  subcomponents: { SummaryGrid },
  args: {
    title: "Web shop",
    badge: <Badge tone="info">Working</Badge>,
    detail: "Team web",
    figures: [
      { label: "Ready", value: 3 },
      { label: "In progress", value: 1 },
      { label: "Review", value: 2 },
    ],
    onOpen: fn(),
  },
  render: (args) => (
    <SummaryGrid>
      <SummaryCard {...args} />
    </SummaryGrid>
  ),
} satisfies Meta<typeof SummaryCard>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Short: Story = { args: { badge: undefined, figures: [] } };
export const Grid: Story = {
  render: (args) => (
    <SummaryGrid>
      <SummaryCard {...args} />
      <SummaryCard {...args} title="Server" badge={<Badge>Paused</Badge>} detail="Team backend" />
      <SummaryCard {...args} title="A long name that does not fit into one line of the card" badge={<Badge tone="warn">Needs a decision</Badge>} />
    </SummaryGrid>
  ),
};
/** Cards of different kinds look different: color, icon and what they show of the state. */
export const Kinds: Story = {
  render: ({ onOpen }) => (
    <SummaryGrid>
      <SummaryCard
        kind={{ accent: "violet", icon: <LayersIcon /> }}
        title="Digital services"
        badge={<Badge tone="ok">Running</Badge>}
        detail="Everything customers can do online"
        figures={[{ label: "Projects", value: 4 }]}
        onOpen={onOpen}
      />
      <SummaryCard
        kind={{ accent: "blue", icon: <FlagIcon /> }}
        title="Web shop"
        badge={<Badge tone="ok">Running</Badge>}
        detail="Digital services"
        figures={[
          { label: "Open", value: 7 },
          { label: "Done", value: 5 },
        ]}
        onOpen={onOpen}
      >
        <StepBar label="Planning · phase 2 of 4" steps={4} current={1} />
      </SummaryCard>
      <SummaryCard
        kind={{ accent: "petrol", icon: <BoardIcon /> }}
        title="Checkout"
        detail="Team web"
        figures={[
          { label: "Ready", value: 3 },
          { label: "In progress", value: 1 },
          { label: "Done", value: 6 },
        ]}
        onOpen={onOpen}
      >
        <ShareBar
          parts={[
            { label: "Ready", value: 3, tone: "info" },
            { label: "In progress", value: 1, tone: "brand" },
            { label: "Done", value: 6, tone: "ok" },
          ]}
        />
      </SummaryCard>
      <SummaryCard
        kind={{ accent: "magenta", icon: <PeopleIcon />, round: true }}
        title="Web"
        detail="Ada, Bob, Eve"
        onOpen={onOpen}
      />
    </SummaryGrid>
  ),
};
