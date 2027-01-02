import type { BadgeProps } from "@uxmichael/glut";
import type { Lane, Priority } from "../api.ts";

export const LANE_TONES: Record<Lane, BadgeProps["tone"]> = {
  backlog: undefined,
  ready: "info",
  in_progress: "brand",
  review: "warn",
  done: "ok",
};

/** From hot to cold: what has to be done is red, what is left out this time has no color. */
export const PRIORITY_TONES: Record<Priority, BadgeProps["tone"]> = {
  must: "danger",
  should: "warn",
  could: "info",
  wont: undefined,
};
