import type { BadgeProps } from "@uxmichael/glut";
import type { Kind, Lane } from "../api.ts";

export const KIND_TONES: Record<Kind, BadgeProps["tone"]> = {
  epic: "brand",
  user_story: "info",
  bug: "danger",
  task: undefined,
};

export const LANE_TONES: Record<Lane, BadgeProps["tone"]> = {
  backlog: undefined,
  ready: "info",
  in_progress: "brand",
  review: "warn",
  done: "ok",
};
