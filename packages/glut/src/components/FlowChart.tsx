import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import { accentClass } from "../accent.ts";
import { classes } from "../classes.ts";
import { useLabels } from "../labels.ts";
import { Button } from "./Button.tsx";
import { Emblem, type KindMark } from "./Emblem.tsx";
import { flowPath, flowSize } from "./flow.ts";
import { WarningIcon } from "./Icon.tsx";

export interface FlowStep {
  id: string;
  title: string;
  /** Pixels from the left and upper edge, never negative. */
  x: number;
  y: number;
  /** What it is, shown by its emblem. */
  kind?: KindMark;
  /** One line about how it works. */
  detail?: string;
  /** How it is going, for example a `Badge`. */
  badge?: ReactNode;
  /** What is wrong with it, in words. */
  problem?: string;
  /** Only a small pill, for a beginning: no line leads to it and it cannot be removed. */
  point?: boolean;
}

export interface FlowLine {
  id: string;
  from: string;
  to: string;
  label?: string;
  /** `done` when the work went along it. */
  tone?: "done" | "danger";
}

export type FlowSelection = { step: string } | { line: string } | null;

export interface FlowChartLabels {
  /** How to work without a mouse. */
  keys: string;
  connect: (step: string) => string;
  /** While the user chooses where a line goes. */
  connecting: (step: string) => string;
  cancel: string;
  /** A line for screen readers. */
  line: (from: string, to: string, label: string) => string;
  moved: (step: string) => string;
  zoomIn: string;
  zoomOut: string;
  fit: string;
}

const LABELS: FlowChartLabels = {
  keys: "Arrow keys move the step, C draws a line from it, Delete removes it.",
  connect: (step) => `Draw a line from ${step}`,
  connecting: (step) => `Choose where the line from ${step} goes.`,
  cancel: "Cancel",
  line: (from, to, label) => `Line from ${from} to ${to}${label && `: ${label}`}`,
  moved: (step) => `${step} moved.`,
  zoomIn: "Larger",
  zoomOut: "Smaller",
  fit: "Show everything",
};

export interface FlowChartProps {
  /** Names the chart for screen readers. */
  label: string;
  steps: readonly FlowStep[];
  lines: readonly FlowLine[];
  /** The step or line whose details are open. */
  value: FlowSelection;
  onChange: (value: FlowSelection) => void;
  /** Without these three the chart only shows. */
  onMove?: (step: string, x: number, y: number) => void;
  onConnect?: (from: string, to: string) => void;
  onRemove?: (what: NonNullable<FlowSelection>) => void;
  /** Buttons at the lower edge, for example to add steps. */
  toolbar?: ReactNode;
  labels?: Partial<FlowChartLabels>;
  className?: string;
}

const ZOOMS = [0.4, 0.5, 0.65, 0.8, 1, 1.25, 1.5];
/** Free space around the steps, so that there is always a place to drag one to. */
const MARGIN = 240;
/** Pixels the pointer moves before it drags. */
const THRESHOLD = 4;
const STEP = 16;

interface Drag {
  /** null moves the view. */
  step: string | null;
  startX: number;
  startY: number;
  fromX: number;
  fromY: number;
  moved: boolean;
}

/** Draws a line: from this step to the pointer. */
interface Draft {
  from: string;
  x?: number;
  y?: number;
}

/**
 * Steps and the lines between them on a plane. Users drag steps and draw lines from the point at their right edge, or
 * click that point and then the step where the line goes. All of it works with the keyboard, too.
 */
export function FlowChart(props: FlowChartProps) {
  const { label, steps, lines, value, onChange, onMove, onConnect, onRemove, toolbar, className } = props;
  const text = useLabels("flowChart", LABELS, props.labels);
  const id = useId();
  const view = useRef<HTMLDivElement>(null);
  const plane = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const drag = useRef<Drag | null>(null);
  /** The step that is dragged, where it is now. */
  const [dragged, setDragged] = useState<{ id: string; x: number; y: number } | null>(null);
  const [panning, setPanning] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [news, setNews] = useState("");

  const placed = useMemo(
    () => steps.map((step) => (step.id === dragged?.id ? { ...step, x: dragged.x, y: dragged.y } : step)),
    [steps, dragged],
  );
  const known = useMemo(() => new Map(placed.map((step) => [step.id, step])), [placed]);
  const size = useMemo(() => {
    const edge = (axis: "x" | "y", length: "width" | "height") =>
      Math.max(0, ...placed.map((step) => step[axis] + flowSize(step)[length])) + MARGIN;
    return { width: edge("x", "width"), height: edge("y", "height") };
  }, [placed]);

  const selectedStep = value && "step" in value ? value.step : null;
  const selectedLine = value && "line" in value ? value.line : null;
  const source = draft && known.get(draft.from);

  // A new step can be outside of what is visible.
  useEffect(() => {
    if (selectedStep === null) return;
    const card = plane.current?.querySelector(`[data-step="${CSS.escape(selectedStep)}"]`);
    card?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [selectedStep]);

  const changeZoom = useCallback((direction: 1 | -1) => {
    setZoom((zoom) => {
      const next = direction > 0 ? ZOOMS.find((step) => step > zoom) : ZOOMS.findLast((step) => step < zoom);
      return next ?? zoom;
    });
  }, []);
  // React listens passively, and then the browser would enlarge the whole page.
  useEffect(() => {
    const element = view.current;
    const turn = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      changeZoom(event.deltaY < 0 ? 1 : -1);
    };
    element?.addEventListener("wheel", turn, { passive: false });
    return () => element?.removeEventListener("wheel", turn);
  }, [changeZoom]);
  const fit = () => {
    const element = view.current;
    if (!element) return;
    const room = Math.min(
      element.clientWidth / (size.width - MARGIN + 40),
      element.clientHeight / (size.height - MARGIN + 40),
    );
    setZoom(ZOOMS.findLast((step) => step <= room) ?? ZOOMS[0]!);
    element.scrollTo?.({ left: 0, top: 0 });
  };

  /** Where the pointer is on the plane. */
  const at = (event: PointerEvent) => {
    const box = plane.current!.getBoundingClientRect();
    return { x: (event.clientX - box.left) / zoom, y: (event.clientY - box.top) / zoom };
  };
  const stepAt = (event: PointerEvent) => {
    const { x, y } = at(event);
    return placed.findLast((step) => {
      const { width, height } = flowSize(step);
      return x >= step.x - 12 && x <= step.x + width && y >= step.y && y <= step.y + height;
    });
  };
  const connect = (from: string, to: FlowStep | undefined) => {
    setDraft(null);
    if (to && to.id !== from && !to.point) onConnect?.(from, to.id);
  };

  const grab = (event: PointerEvent<HTMLElement>, step: FlowStep | null) => {
    if (event.button !== 0 || draft) return;
    if (step && !onMove) return;
    // A touch on the plane scrolls by itself.
    if (!step && event.pointerType === "touch") return;
    event.stopPropagation();
    const { scrollLeft, scrollTop } = view.current!;
    drag.current = {
      step: step?.id ?? null,
      startX: event.clientX,
      startY: event.clientY,
      fromX: step ? step.x : scrollLeft,
      fromY: step ? step.y : scrollTop,
      moved: false,
    };
    // The plane takes the pointer only once it moves: a click goes to whoever has the pointer, not to the step or line.
    if (step) event.currentTarget.setPointerCapture?.(event.pointerId);
  };
  const pull = (event: PointerEvent<HTMLElement>) => {
    if (draft) {
      if (draft.x !== undefined) setDraft({ from: draft.from, ...at(event) });
      return;
    }
    const now = drag.current;
    if (!now) return;
    const [x, y] = [event.clientX - now.startX, event.clientY - now.startY];
    if (!now.moved && Math.hypot(x, y) < THRESHOLD) return;
    if (now.step === null) {
      if (event.buttons === 0) {
        // Let go outside of the chart.
        drag.current = null;
        return;
      }
      if (!now.moved) view.current!.setPointerCapture?.(event.pointerId);
      now.moved = true;
      setPanning(true);
      view.current!.scrollLeft = now.fromX - x;
      view.current!.scrollTop = now.fromY - y;
    } else {
      now.moved = true;
      setDragged({
        id: now.step,
        x: Math.max(0, Math.round(now.fromX + x / zoom)),
        y: Math.max(0, Math.round(now.fromY + y / zoom)),
      });
    }
  };
  const release = () => {
    if (dragged) onMove?.(dragged.id, dragged.x, dragged.y);
    setDragged(null);
    setPanning(false);
    // The click that follows still has to know whether this was a drag.
    setTimeout(() => (drag.current = null));
  };

  const choose = (step: FlowStep) => {
    if (drag.current?.moved) return;
    if (draft) connect(draft.from, step);
    else onChange({ step: step.id });
  };
  const onStepKey = (event: KeyboardEvent, step: FlowStep) => {
    const length = event.shiftKey ? 4 * STEP : STEP;
    const [x, y] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key] ?? [];
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (x !== undefined && y !== undefined && onMove && !draft) {
      onMove(step.id, Math.max(0, step.x + x * length), Math.max(0, step.y + y * length));
      setNews(text.moved(step.title));
    } else if (event.key.toLowerCase() === "c" && onConnect && !draft) setDraft({ from: step.id });
    else if ((event.key === "Delete" || event.key === "Backspace") && onRemove && !step.point) onRemove({ step: step.id });
    else return;
    event.preventDefault();
  };

  return (
    <div
      className={classes("g-flow", draft && "g-flow--connecting", className)}
      role="group"
      aria-label={label}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !draft) return;
        event.stopPropagation();
        setDraft(null);
      }}
    >
      <div
        ref={view}
        className={classes("g-flow__view", panning && "g-flow__view--panning")}
        onPointerDown={(event) => grab(event, null)}
        onPointerMove={pull}
        onPointerUp={() => {
          if (!drag.current?.moved) drag.current = null;
        }}
        onLostPointerCapture={release}
        onClick={(event) => {
          if (drag.current?.moved || (event.target as Element).closest("button, [data-line]")) return;
          if (draft) setDraft(null);
          else onChange(null);
        }}
      >
        <div className="g-flow__room" style={{ width: size.width * zoom, height: size.height * zoom }}>
          <div ref={plane} className="g-flow__plane" style={{ ...size, transform: `scale(${zoom})` }}>
            <svg className="g-flow__lines" width={size.width} height={size.height} aria-hidden="true">
              <defs>
                {["plain", "done", "danger", "chosen"].map((look) => (
                  <marker
                    key={look}
                    id={`${id}-${look}`}
                    className={`g-flow__tip--${look}`}
                    viewBox="0 0 10 10"
                    refX="9"
                    refY="5"
                    markerWidth="9"
                    markerHeight="9"
                    markerUnits="userSpaceOnUse"
                    orient="auto"
                  >
                    <path d="M0 0.5L10 5L0 9.5z" />
                  </marker>
                ))}
              </defs>
              {lines.map((line) => {
                const [from, to] = [known.get(line.from), known.get(line.to)];
                if (!from || !to) return null;
                const path = flowPath(from, to, placed);
                const look = line.id === selectedLine ? "chosen" : (line.tone ?? "plain");
                return (
                  <g
                    key={line.id}
                    data-line={line.id}
                    className={classes("g-flow__line", `g-flow__line--${look}`, path.back && "g-flow__line--back")}
                    onClick={() => !draft && onChange({ line: line.id })}
                  >
                    {/* Wide enough to hit. */}
                    <path className="g-flow__hit" d={path.d} />
                    <path d={path.d} markerEnd={`url(#${CSS.escape(`${id}-${look}`)})`} />
                  </g>
                );
              })}
              {source && draft?.x !== undefined && draft.y !== undefined && (
                <path
                  className="g-flow__draft"
                  d={`M${source.x + flowSize(source).width} ${source.y + flowSize(source).height / 2} L${draft.x} ${draft.y}`}
                />
              )}
            </svg>
            <ul className="g-flow__steps">
              {placed.map((step) => (
                <li
                  key={step.id}
                  data-step={step.id}
                  className={classes(
                    "g-flow__step",
                    step.point && "g-flow__step--point",
                    accentClass(step.kind?.accent),
                    step.id === selectedStep && "g-flow__step--chosen",
                    step.id === dragged?.id && "g-flow__step--dragged",
                    step.problem !== undefined && "g-flow__step--problem",
                    draft && (step.id === draft.from || step.point) && "g-flow__step--closed",
                  )}
                  style={{ transform: `translate(${step.x}px, ${step.y}px)`, ...flowSize(step) }}
                >
                  {step.kind && <Emblem {...step.kind} small />}
                  {/* The button covers the whole step. */}
                  <button
                    type="button"
                    className="g-flow__name"
                    title={step.title}
                    aria-current={step.id === selectedStep || undefined}
                    aria-describedby={onMove && `${id}-keys`}
                    onClick={() => choose(step)}
                    onKeyDown={(event) => onStepKey(event, step)}
                    onPointerDown={(event) => grab(event, step)}
                    onPointerMove={pull}
                    onLostPointerCapture={release}
                  >
                    {step.title}
                  </button>
                  {step.detail && <span className="g-flow__detail">{step.detail}</span>}
                  {(step.badge || step.problem) && (
                    <span className="g-flow__state">
                      {step.badge}
                      {step.problem && (
                        <span className="g-flow__problem" title={step.problem}>
                          <WarningIcon />
                          <span>{step.problem}</span>
                        </span>
                      )}
                    </span>
                  )}
                  {onConnect && (
                    <button
                      type="button"
                      className="g-flow__port"
                      aria-label={text.connect(step.title)}
                      title={text.connect(step.title)}
                      onPointerDown={(event) => {
                        if (event.button !== 0 || draft) return;
                        event.stopPropagation();
                        event.currentTarget.setPointerCapture?.(event.pointerId);
                        setDraft({ from: step.id, ...at(event) });
                      }}
                      onPointerMove={pull}
                      onPointerUp={(event) => {
                        if (draft?.from !== step.id || draft.x === undefined) return;
                        const target = stepAt(event);
                        // Released on the point itself: it was a click, and the next one chooses the step.
                        if (target?.id === step.id || !target) setDraft(target ? { from: step.id } : null);
                        else connect(step.id, target);
                      }}
                      onKeyDown={(event) => {
                        if (event.key !== "Enter" && event.key !== " ") return;
                        event.preventDefault();
                        setDraft({ from: step.id });
                      }}
                    />
                  )}
                </li>
              ))}
            </ul>
            <ul className="g-flow__labels">
              {lines.map((line) => {
                const [from, to] = [known.get(line.from), known.get(line.to)];
                if (!from || !to) return null;
                const { x, y } = flowPath(from, to, placed);
                return (
                  <li key={line.id} style={{ transform: `translate(${x}px, ${y}px)` }}>
                    <button
                      type="button"
                      className={classes(
                        "g-flow__label",
                        !line.label && "g-flow__label--bare",
                        line.id === selectedLine && "g-flow__label--chosen",
                      )}
                      aria-label={text.line(from.title, to.title, line.label ?? "")}
                      aria-current={line.id === selectedLine || undefined}
                      onClick={() => !draft && onChange({ line: line.id })}
                      onKeyDown={(event) => {
                        if ((event.key !== "Delete" && event.key !== "Backspace") || !onRemove) return;
                        event.preventDefault();
                        onRemove({ line: line.id });
                      }}
                    >
                      {line.label}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </div>
      {source && draft?.x === undefined && (
        <div className="g-flow__hint">
          <span>{text.connecting(source.title)}</span>
          <Button small onClick={() => setDraft(null)}>
            {text.cancel}
          </Button>
        </div>
      )}
      <div className="g-flow__bar">
        {toolbar && <div className="g-flow__tools">{toolbar}</div>}
        <div className="g-flow__tools g-flow__zoom">
          <Button small variant="ghost" aria-label={text.zoomOut} title={text.zoomOut} disabled={zoom <= ZOOMS[0]!} onClick={() => changeZoom(-1)}>
            −
          </Button>
          <Button small variant="ghost" aria-label={text.fit} title={text.fit} onClick={fit}>
            {Math.round(zoom * 100)} %
          </Button>
          <Button small variant="ghost" aria-label={text.zoomIn} title={text.zoomIn} disabled={zoom >= ZOOMS.at(-1)!} onClick={() => changeZoom(1)}>
            +
          </Button>
        </div>
      </div>
      {onMove && (
        <span id={`${id}-keys`} hidden>
          {text.keys}
        </span>
      )}
      <span className="g-visually-hidden" role="status">
        {source && draft?.x === undefined ? text.connecting(source.title) : news}
      </span>
    </div>
  );
}
