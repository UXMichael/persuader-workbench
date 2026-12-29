import type { Meta, StoryObj } from "@storybook/react-vite";
import { Badge } from "./Badge.tsx";
import { Panel } from "./Panel.tsx";
import { ShareBar } from "./ShareBar.tsx";
import { Timeline, TimelineEntry } from "./Timeline.tsx";

const meta = { title: "Data/Timeline", component: Timeline } satisfies Meta<typeof Timeline>;
export default meta;
type Story = StoryObj<typeof meta>;

const open = () => {};

export const Milestones: Story = {
  render: () => (
    <Panel small title="Milestones">
      <Timeline aria-label="Milestones">
        <TimelineEntry
          title="First draft"
          time="1 Mar 2027"
          dateTime="2027-03-01"
          state="done"
          badge={<Badge state="done">Reached</Badge>}
          onOpen={open}
        >
          <ShareBar parts={[{ label: "Done", value: 8, tone: "ok" }]} />
        </TimelineEntry>
        <TimelineEntry
          title="Test with ten offices"
          time="31 Mar 2027"
          dateTime="2027-03-31"
          state="late"
          badge={<Badge state="failed">Overdue</Badge>}
          description="Ten offices work with it for two weeks and say what is missing."
          onOpen={open}
        >
          <ShareBar
            parts={[
              { label: "Done", value: 5, tone: "ok" },
              { label: "Open", value: 3 },
            ]}
          />
        </TimelineEntry>
        <TimelineEntry title="Open to everybody" time="1 Jun 2027" dateTime="2027-06-01" state="current" onOpen={open} />
        <TimelineEntry title="Second language" time="No date" onOpen={open} />
      </Timeline>
    </Panel>
  ),
};

/** Nothing to open, and hardly any room. */
export const Narrow: Story = {
  render: () => (
    <div style={{ width: 280 }}>
      <Timeline aria-label="Versions">
        <TimelineEntry title="2.0.0" time="12 Dec 2026" state="done" description="New look" />
        <TimelineEntry title="2.1.0" time="Next" state="current" description="Search in all documents" />
      </Timeline>
    </div>
  ),
};
