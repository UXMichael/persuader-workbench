// How each kind of thing looks: one color, one icon and one shape, the same on every page and in the navigation.
// Red, amber and green are left to states.
import {
  AgentIcon,
  BoardIcon,
  BookIcon,
  BranchesIcon,
  BugIcon,
  CheckIcon,
  ClockIcon,
  DecisionIcon,
  FlagIcon,
  FlowIcon,
  LayersIcon,
  MountainIcon,
  PeopleIcon,
  PersonIcon,
  TargetIcon,
  type KindMark,
} from "@uxmichael/glut";
import type { Kind } from "./api.ts";
import type { StepKind } from "./workflows.ts";

export const MARKS = {
  portfolio: { accent: "violet", icon: <LayersIcon /> },
  // The same family as the portfolios, which it belongs to.
  programme: { accent: "violet", icon: <BranchesIcon /> },
  project: { accent: "blue", icon: <FlagIcon /> },
  milestone: { accent: "blue", icon: <TargetIcon />, round: true },
  board: { accent: "petrol", icon: <BoardIcon /> },
  team: { accent: "magenta", icon: <PeopleIcon />, round: true },
  document: { accent: "slate", icon: <BookIcon /> },
  workflow: { accent: "ember", icon: <FlowIcon /> },
  agent: { accent: "ember", icon: <AgentIcon />, round: true },
  schedule: { accent: "ember", icon: <ClockIcon /> },
} satisfies Record<string, KindMark>;

/** The kinds of work items on a board. */
export const ITEM_MARKS: Record<Kind, KindMark> = {
  epic: { accent: "violet", icon: <MountainIcon /> },
  user_story: { accent: "blue", icon: <PersonIcon /> },
  bug: { accent: "ember", icon: <BugIcon /> },
  task: { accent: "slate", icon: <CheckIcon /> },
};

/** The steps of a workflow. */
export const STEP_MARKS: Record<StepKind, KindMark> = {
  agent: MARKS.agent,
  decision: { accent: "petrol", icon: <DecisionIcon /> },
  approval: { accent: "magenta", icon: <PersonIcon />, round: true },
  workflow: MARKS.workflow,
};
