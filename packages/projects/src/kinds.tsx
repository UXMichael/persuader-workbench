// How each kind of thing looks: one color, one icon and one shape, the same on every page and in the navigation.
// Red, amber and green are left to states.
import {
  BoardIcon,
  BookIcon,
  BranchesIcon,
  BugIcon,
  CheckIcon,
  FlagIcon,
  LayersIcon,
  MountainIcon,
  PeopleIcon,
  PersonIcon,
  type KindMark,
} from "@uxmichael/glut";
import type { Kind } from "./api.ts";

export const MARKS = {
  portfolio: { accent: "violet", icon: <LayersIcon /> },
  // The same family as the portfolios, which it belongs to.
  programme: { accent: "violet", icon: <BranchesIcon /> },
  project: { accent: "blue", icon: <FlagIcon /> },
  board: { accent: "petrol", icon: <BoardIcon /> },
  team: { accent: "magenta", icon: <PeopleIcon />, round: true },
  document: { accent: "slate", icon: <BookIcon /> },
} satisfies Record<string, KindMark>;

/** The kinds of work items on a board. */
export const ITEM_MARKS: Record<Kind, KindMark> = {
  epic: { accent: "violet", icon: <MountainIcon /> },
  user_story: { accent: "blue", icon: <PersonIcon /> },
  bug: { accent: "ember", icon: <BugIcon /> },
  task: { accent: "slate", icon: <CheckIcon /> },
};
