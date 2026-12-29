import type { ReactNode } from "react";

/** A line icon in the style of Glut: 20 px, round ends, in the color of the text. */
export function Icon({ children, strokeWidth = 1.5 }: { children: ReactNode; strokeWidth?: number }) {
  return (
    <svg
      viewBox="0 0 20 20"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

/** The language, or the world. */
export const GlobeIcon = () => (
  <Icon>
    <circle cx="10" cy="10" r="7" />
    <path d="M3 10h14M10 3c2.2 2 3.2 4.3 3.2 7s-1 5-3.2 7c-2.2-2-3.2-4.3-3.2-7s1-5 3.2-7z" />
  </Icon>
);

/** A star, for favorites. */
export function StarIcon() {
  return (
    <Icon>
      <path d="M10 2.8l2.2 4.5 5 .7-3.6 3.5.9 4.9-4.5-2.3-4.5 2.3.9-4.9L2.8 8l5-.7z" />
    </Icon>
  );
}

/** A bin, for deleting. */
export function TrashIcon() {
  return (
    <Icon>
      <path d="M3.5 5.5h13M8 5.5V3.5h4v2M5 5.5l.8 11h8.4l.8-11M8.4 8.8v4.6M11.6 8.8v4.6" />
    </Icon>
  );
}

/** Something new. */
export const PlusIcon = () => (
  <Icon strokeWidth={2}>
    <path d="M10 4.5v11M4.5 10h11" />
  </Icon>
);

/** Something starts to run. */
export const PlayIcon = () => (
  <Icon>
    <path d="M6.5 4.2v11.6l9-5.8z" fill="currentColor" />
  </Icon>
);

/** Back to where one came from. */
export const ArrowLeftIcon = () => (
  <Icon>
    <path d="M16 10H4M9 5l-5 5 5 5" />
  </Icon>
);

/** An overview. */
export const TilesIcon = () => (
  <Icon>
    <path d="M3.5 3.5h5.5v7H3.5zM11 3.5h5.5v4H11zM11 9.5h5.5v7H11zM3.5 12.5h5.5v4H3.5z" />
  </Icon>
);

/** Several things on top of each other, such as a portfolio. */
export const LayersIcon = () => (
  <Icon>
    <path d="M10 3l7 3.6-7 3.6-7-3.6zM3 10l7 3.6 7-3.6M3 13.4L10 17l7-3.6" />
  </Icon>
);

/** One thing that holds others together, such as a programme. */
export const BranchesIcon = () => (
  <Icon>
    <path d="M7.5 3h5v4h-5zM2.5 13h5v4h-5zM12.5 13h5v4h-5zM10 7v3M5 13v-3h10v3" />
  </Icon>
);

/** A goal, such as a project. */
export const FlagIcon = () => (
  <Icon>
    <path d="M5 17.5V3M5 3.8c3.5-1.6 6 1.6 10.5 0v7.4c-4.5 1.6-7-1.6-10.5 0" />
  </Icon>
);

/** A point to be reached. */
export const TargetIcon = () => (
  <Icon>
    <circle cx="10" cy="10" r="7" />
    <circle cx="10" cy="10" r="3.4" />
    <path d="M10 10h.01" />
  </Icon>
);

/** People who belong together. */
export const PeopleIcon = () => (
  <Icon>
    <circle cx="7.5" cy="7" r="2.8" />
    <path d="M2.5 16c.3-3 2.2-4.6 5-4.6s4.7 1.6 5 4.6M12.6 4.5a2.6 2.6 0 0 1 0 5M14.2 11.9c2 .5 3.1 1.9 3.3 4.1" />
  </Icon>
);

/** A program that works on its own. */
export const AgentIcon = () => (
  <Icon>
    <rect x="3.5" y="7" width="13" height="9" rx="2.5" />
    <path d="M10 7V4.2M7.5 11v1.2M12.5 11v1.2M1.8 10.5v2.5M18.2 10.5v2.5" />
    <circle cx="10" cy="3.2" r="1" />
  </Icon>
);

/** A folder on a computer. */
export const FolderIcon = () => (
  <Icon>
    <path d="M2.8 15.5v-11h5l1.8 2.2h7.6v8.8z" />
  </Icon>
);

/** Work in lanes. */
export const BoardIcon = () => (
  <Icon>
    <rect x="3" y="3.5" width="14" height="13" rx="2" />
    <path d="M6.3 6.8v6.5M10 6.8v3.5M13.7 6.8v5" strokeWidth="2" />
  </Icon>
);

/** Knowledge to look things up in. */
export const BookIcon = () => (
  <Icon>
    <path d="M10 5.3C8 3.9 5.6 3.7 3 4v11.2c2.6-.3 5-.1 7 1.3 2-1.4 4.4-1.6 7-1.3V4c-2.6-.3-5-.1-7 1.3zM10 5.3v11.2" />
  </Icon>
);

/** A conversation. */
export const ChatIcon = () => (
  <Icon>
    <path d="M3 4h14v9.5H9.5L5.8 16.8v-3.3H3zM6.5 7.5h7M6.5 10h4.5" />
  </Icon>
);

/** A machine that calculates, such as a model. */
export const ChipIcon = () => (
  <Icon>
    <rect x="5" y="5" width="10" height="10" rx="1.5" />
    <path d="M8 8h4v4H8zM7.5 5V2.5M12.5 5V2.5M7.5 17.5V15M12.5 17.5V15M5 7.5H2.5M5 12.5H2.5M17.5 7.5H15M17.5 12.5H15" />
  </Icon>
);

/** Something that is added to the application. */
export const PuzzleIcon = () => (
  <Icon>
    <path d="M3.5 6.5h4c-1-2 0-3.5 1.5-3.5s2.5 1.5 1.5 3.5h3.5v3.5c2-1 3.5 0 3.5 1.5s-1.5 2.5-3.5 1.5v4H3.5z" />
  </Icon>
);

/** Numbers over time. */
export const ChartIcon = () => (
  <Icon>
    <path d="M3 17h14M5.5 14v-3M10 14V4.5M14.5 14V8" strokeWidth="2" />
  </Icon>
);

/** Settings. */
export const SlidersIcon = () => (
  <Icon>
    <path d="M3 6h7.5M14.5 6H17M3 14h2.5M9.5 14H17" />
    <circle cx="12.5" cy="6" r="2" />
    <circle cx="7.5" cy="14" r="2" />
  </Icon>
);

/** Something to do. */
export const CheckIcon = () => (
  <Icon>
    <rect x="3.5" y="3.5" width="13" height="13" rx="2.5" />
    <path d="M6.8 10.2l2.3 2.3 4.3-5" />
  </Icon>
);

/** A mistake in a program. */
export const BugIcon = () => (
  <Icon>
    <path d="M6.5 9a3.5 3.5 0 0 1 7 0v3.5a3.5 3.5 0 0 1-7 0zM7.5 6L6 3.8M12.5 6L14 3.8M6.5 10.8H3M17 10.8h-3.5M6.5 8L4 6.5M13.5 8L16 6.5M6.8 13.8L4.3 16M13.2 13.8l2.5 2.2M10 9v6.5" />
  </Icon>
);

/** What a person wants to do with something. */
export const PersonIcon = () => (
  <Icon>
    <circle cx="10" cy="6.5" r="3" />
    <path d="M4 16.5c.4-3.3 2.6-5 6-5s5.6 1.7 6 5" />
  </Icon>
);

/** Work so large that it is divided. */
export const MountainIcon = () => (
  <Icon>
    <path d="M2.5 16L8 6l3.2 5.5L13 8.8 17.5 16zM6.5 8.8l1.5 1.2 1.3-1.2" />
  </Icon>
);

/** How somebody or something works, such as a profile. */
export const ProfileIcon = () => (
  <Icon>
    <rect x="2.5" y="4.5" width="15" height="11" rx="2" />
    <circle cx="7" cy="9" r="1.7" />
    <path d="M4.5 13c.4-1.3 1.3-1.9 2.5-1.9s2.1.6 2.5 1.9M12 8.5h3M12 11.5h3" />
  </Icon>
);

/** What the application is connected with, such as a server. */
export const PlugIcon = () => (
  <Icon>
    <path d="M7 3v4M13 3v4M5 7h10v2.5a5 5 0 0 1-10 0zM10 14.5V17.5" />
  </Icon>
);

/** Something is finished, as expected. */
export const DoneIcon = () => (
  <Icon strokeWidth={1.8}>
    <path d="m4.5 10.5 3.5 3.5 7.5-8" />
  </Icon>
);

/** Something is there and ready for use. */
export const InstalledIcon = () => (
  <Icon strokeWidth={1.8}>
    <path d="M10 3v9M6.5 8.5 10 12l3.5-3.5M4 16h12" />
  </Icon>
);

/** Something has started and has no result yet. */
export const StartedIcon = () => (
  <Icon strokeWidth={1.8}>
    <path d="M7 4.5v11l8.5-5.5z" />
  </Icon>
);

/** Something starts later. */
export const ClockIcon = () => (
  <Icon strokeWidth={1.8}>
    <circle cx="10" cy="10" r="7" />
    <path d="M10 6v4l2.8 1.8" />
  </Icon>
);

/** Something is on hold. */
export const PauseIcon = () => (
  <Icon strokeWidth={1.8}>
    <path d="M7.5 5v10M12.5 5v10" />
  </Icon>
);

/** Something needs attention. */
export const WarningIcon = () => (
  <Icon strokeWidth={1.8}>
    <path d="M10 3.2 17.4 16H2.6zM10 8v3.6M10 13.8v.1" />
  </Icon>
);

/** Something ended without a result. */
export const CrossIcon = () => (
  <Icon strokeWidth={1.8}>
    <path d="m5.5 5.5 9 9M14.5 5.5l-9 9" />
  </Icon>
);

/** A way that divides. */
export const DecisionIcon = () => (
  <Icon>
    <path d="M10 3l7 7-7 7-7-7z" />
  </Icon>
);

/** Steps that follow each other. */
export const FlowIcon = () => (
  <Icon>
    <circle cx="4.8" cy="10" r="2.3" />
    <circle cx="15.2" cy="4.8" r="2.3" />
    <circle cx="15.2" cy="15.2" r="2.3" />
    <path d="M6.9 9L13.1 5.9M6.9 11l6.2 3.1" />
  </Icon>
);
