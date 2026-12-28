import type { BadgeProps } from "@uxmichael/glut";
import type { Lane } from "../api.ts";

export const LANE_TONES: Record<Lane, BadgeProps["tone"]> = {
  backlog: undefined,
  ready: "info",
  in_progress: "brand",
  review: "warn",
  done: "ok",
};
