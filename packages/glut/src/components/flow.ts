// The geometry of a `FlowChart`: where lines run and how steps are put in order.

/** Every step has the same size, so that lines need no measuring. */
export const FLOW_STEP = { width: 232, height: 92 };
export const FLOW_POINT = { width: 104, height: 40 };
/** Free space between steps that `arrangeFlow` leaves. */
const GAP = { x: 88, y: 36 };
const EDGE = 40;

interface Placed {
  id: string;
  x: number;
  y: number;
  /** A small one that is only a beginning or an end. */
  point?: boolean;
}

export const flowSize = (step: Placed) => (step.point ? FLOW_POINT : FLOW_STEP);

export interface FlowPath {
  d: string;
  /** Where its label is. */
  x: number;
  y: number;
  /** Whether it leads back to the left. */
  back: boolean;
}

/** Forward from the right edge to the left one, down from edge to edge, and back below all steps on the way. */
export function flowPath(from: Placed, to: Placed, steps: readonly Placed[] = []): FlowPath {
  const [a, b] = [flowSize(from), flowSize(to)];
  const right = { x: from.x + a.width, y: from.y + a.height / 2 };
  const left = { x: to.x, y: to.y + b.height / 2 };
  if (left.x >= right.x + 16) {
    const bend = Math.max(32, (left.x - right.x) / 2);
    return {
      ...curve(right, { x: right.x + bend, y: right.y }, { x: left.x - bend, y: left.y }, left),
      back: false,
    };
  }
  const bottom = { x: from.x + a.width / 2, y: from.y + a.height };
  const top = { x: to.x + b.width / 2, y: to.y };
  // Only to a step nearby: a long line would run flat between the rows.
  if (top.y >= bottom.y + 16 && Math.abs(top.x - bottom.x) <= FLOW_STEP.width + GAP.x) {
    const bend = Math.max(24, (top.y - bottom.y) / 2);
    return {
      ...curve(bottom, { x: bottom.x, y: bottom.y + bend }, { x: top.x, y: top.y - bend }, top),
      back: false,
    };
  }
  // Beside the middle, where a line down may start.
  const start = { x: bottom.x + 32, y: bottom.y };
  const end = { x: to.x + b.width / 2, y: to.y + b.height };
  const [low, high] = [Math.min(start.x, end.x), Math.max(start.x, end.x)];
  const over = (step: Placed, low: number, high: number) => step.x < high && step.x + flowSize(step).width > low;
  const above = steps.filter((step) => over(step, low, high));
  const floor = Math.max(start.y, end.y, ...above.map((step) => step.y + flowSize(step).height)) + 32;
  // With another step below one of the ends, the line goes through the gap beside it.
  const isBlocked = ({ x, y }: Point) => steps.some((step) => over(step, x, x) && step.y >= y);
  const points = [
    ...(isBlocked(start) ? [right, { x: right.x + 28, y: right.y }, { x: right.x + 28, y: floor }] : [start, { x: start.x, y: floor }]),
    ...(isBlocked(end) ? [{ x: left.x - 28, y: floor }, { x: left.x - 28, y: left.y }, left] : [{ x: end.x, y: floor }, end]),
  ];
  return { d: angled(points), x: (start.x + end.x) / 2, y: floor, back: true };
}

/** Straight lines with round corners. */
function angled(points: readonly Point[]): string {
  const toward = (from: Point, to: Point, length: number) => {
    const share = length / (Math.hypot(to.x - from.x, to.y - from.y) || 1);
    return `${from.x + (to.x - from.x) * share} ${from.y + (to.y - from.y) * share}`;
  };
  const parts = points.map((point, index) => {
    const [before, after] = [points[index - 1], points[index + 1]];
    if (!before) return `M${point.x} ${point.y}`;
    if (!after) return `L${point.x} ${point.y}`;
    const sides = [before, after].map(({ x, y }) => Math.hypot(point.x - x, point.y - y) / 2);
    const radius = Math.min(16, ...sides);
    return `L${toward(point, before, radius)} Q${point.x} ${point.y}, ${toward(point, after, radius)}`;
  });
  return parts.join(" ");
}

type Point = { x: number; y: number };

function curve(a: Point, b: Point, c: Point, d: Point) {
  const middle = (axis: "x" | "y") => (a[axis] + 3 * b[axis] + 3 * c[axis] + d[axis]) / 8;
  const text = [b, c, d].map(({ x, y }) => `${x} ${y}`).join(", ");
  return { d: `M${a.x} ${a.y} C${text}`, x: middle("x"), y: middle("y") };
}

/**
 * Puts the steps in columns by the longest way that leads to them and returns their places. Lines that close a circle
 * do not count. Within a column the steps follow those before them.
 */
export function arrangeFlow(
  steps: readonly Placed[],
  lines: readonly { from: string; to: string }[],
): Map<string, { x: number; y: number }> {
  const next = new Map(steps.map(({ id }) => [id, [] as string[]]));
  for (const { from, to } of lines) if (next.has(to)) next.get(from)?.push(to);

  // Depth first; a line to a step that is still open leads back.
  const state = new Map<string, "open" | "done">();
  const order: string[] = [];
  const forward: [string, string][] = [];
  const visit = (id: string) => {
    state.set(id, "open");
    for (const to of next.get(id)!) {
      if (state.get(to) === "open") continue;
      forward.push([id, to]);
      if (!state.has(to)) visit(to);
    }
    state.set(id, "done");
    order.unshift(id);
  };
  const targets = new Set(lines.map(({ to }) => to));
  for (const { id } of [...steps].sort((a, b) => Number(targets.has(a.id)) - Number(targets.has(b.id)))) {
    if (!state.has(id)) visit(id);
  }

  const column = new Map(order.map((id) => [id, 0]));
  const before = new Map(order.map((id) => [id, [] as string[]]));
  for (const id of order) {
    for (const [from, to] of forward) {
      if (from !== id) continue;
      column.set(to, Math.max(column.get(to)!, column.get(id)! + 1));
      before.get(to)!.push(from);
    }
  }
  const columns: string[][] = [];
  for (const id of order) (columns[column.get(id)!] ??= []).push(id);

  const known = new Map(steps.map((step) => [step.id, step]));
  const middle = new Map<string, number>();
  const heights = columns.map((ids) => ids.reduce((sum, id) => sum + flowSize(known.get(id)!).height + GAP.y, -GAP.y));
  const height = Math.max(0, ...heights);
  const places = new Map<string, { x: number; y: number }>();
  let x = EDGE;
  columns.forEach((ids, index) => {
    const wanted = (id: string) => {
      const from = before.get(id)!.flatMap((step) => middle.get(step) ?? []);
      return from.length > 0 ? from.reduce((sum, value) => sum + value, 0) / from.length : height / 2;
    };
    let y = EDGE + (height - heights[index]!) / 2;
    for (const id of ids.map((id) => ({ id, wanted: wanted(id) })).sort((a, b) => a.wanted - b.wanted).map(({ id }) => id)) {
      const size = flowSize(known.get(id)!);
      places.set(id, { x, y: Math.round(y) });
      middle.set(id, y + size.height / 2);
      y += size.height + GAP.y;
    }
    x += Math.max(...ids.map((id) => flowSize(known.get(id)!).width)) + GAP.x;
  });
  return places;
}
