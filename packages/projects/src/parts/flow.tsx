// How workflows and their runs are shown on a `FlowChart`.
import {
  Badge,
  type BadgeProps,
  type BadgeState,
  type FlowLine as ChartLine,
  type FlowStep as ChartStep,
} from "@uxmichael/glut";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useProjects, type LocalRun, type RunControl } from "../context.tsx";
import { STEP_MARKS } from "../kinds.tsx";
import { useTexts, type Translate } from "../texts.ts";
import {
  isRunOver,
  START,
  type Definition,
  type FlowLine,
  type FlowStep,
  type Problem,
  type Run,
  type RunRecord,
  type RunState,
  type Workflow,
  type WorkflowAgent,
} from "../workflows.ts";

/** What steps name: the agents and workflows of the project. */
export interface Named {
  agents: readonly WorkflowAgent[];
  workflows: readonly Workflow[];
}

/** One line about how a step works. */
function detailOf(step: FlowStep, { agents, workflows }: Named, t: Translate): string {
  if (step.kind === "approval") return t("flow.kind.approval");
  if (step.kind === "workflow") return workflows.find(({ id }) => id === step.workflow)?.name ?? "";
  if (step.kind === "decision" && step.by === "rules") return t("flow.byRules");
  const agent = agents.find(({ id }) => id === step.agent);
  if (!agent) return "";
  const { model, mode, project } = agent.definition;
  // What it changes in the project is worth more than that it reads files.
  const does = project === "write" && mode === "ask" ? t("agents.access.write") : t(`agents.${mode}`);
  const parts =
    step.kind === "decision"
      ? [agent.name]
      : [agent.name === step.name ? (model ?? t("agents.usualModel")) : agent.name, does];
  return parts.join(" · ");
}

/** The word on a line: its name, or what has to be the case. */
function labelOf(line: FlowLine, from: FlowStep | undefined, t: Translate): string {
  if (from?.kind === "approval") return line.outcome === "returned" ? t("flow.returned") : t("flow.approved");
  if (line.name) return line.name;
  if (from?.kind !== "decision" || from.by !== "rules") return "";
  const { rule } = line;
  if (!rule) return t("flow.otherwise");
  if (rule.test === "round") return `${t("flow.ruleRound")} ${rule.at_least}`;
  return t(rule.test === "contains" ? "flow.labelContains" : "flow.labelLacks", { text: rule.text });
}

export function chartSteps(
  definition: Definition,
  named: Named,
  t: Translate,
  more: { problems?: readonly Problem[]; badge?: (step: FlowStep) => ChartStep["badge"] } = {},
): ChartStep[] {
  const word = problemText(t);
  const problemOf = (id: string) => {
    // What is wrong with a line shows at the step that it leaves.
    const own = more.problems?.find(
      ({ at }) => at === id || definition.lines.some((line) => line.id === at && line.from === id),
    );
    return own && word(own);
  };
  return [
    { id: START, title: t("flow.start"), ...definition.start, point: true, problem: problemOf(START) },
    ...definition.steps.map((step) => ({
      id: step.id,
      title: step.name,
      x: Math.max(0, step.x),
      y: Math.max(0, step.y),
      kind: STEP_MARKS[step.kind],
      detail: detailOf(step, named, t),
      badge: more.badge?.(step),
      problem: problemOf(step.id),
    })),
  ];
}

export const chartLines = (definition: Definition, t: Translate, tone?: (line: FlowLine) => ChartLine["tone"]) =>
  definition.lines.map((line): ChartLine => {
    const from = definition.steps.find(({ id }) => id === line.from);
    return { id: line.id, from: line.from, to: line.to, label: labelOf(line, from, t), tone: tone?.(line) };
  });

export const problemText = (t: Translate) => (problem: Problem) =>
  t(`flow.problem.${problem.code}`, { about: problem.about ?? "" });

const RUN_STATES: Record<RunState, BadgeState> = {
  running: "running",
  paused: "paused",
  waiting: "incomplete",
  failed: "failed",
  done: "done",
  cancelled: "paused",
};

export function RunBadge({ state, ...props }: { state: RunState } & Omit<BadgeProps, "state" | "children">) {
  const t = useTexts();
  return (
    <Badge state={RUN_STATES[state]} {...props}>
      {t(`runs.state.${state}`)}
    </Badge>
  );
}

/** What a run does at the moment: an open question counts most, then what a runner has not done yet. */
export function RunStateBadge({ run, asks }: { run: Pick<Run, "state" | "runner">; asks: boolean }) {
  const t = useTexts();
  const { state, runner } = run;
  if (runner && !isRunOver(state)) {
    if (runner.wanted === "cancel") return <Badge state="paused">{t("runs.runner.cancelling")}</Badge>;
    if (runner.wanted === "pause" && state === "running") return <Badge state="paused">{t("runs.runner.pausing")}</Badge>;
  }
  if (asks && state === "running") return <AsksBadge />;
  if (runner && state === "running" && !runner.claimed) return <Badge state="started">{t("runs.runner.queued")}</Badge>;
  return <RunBadge state={state} />;
}

const PROBLEMS = ["lost", "rights", "cost", "unanswered"] as const;

/** Why a run on a runner does not go on, "" without a reason. */
export function useRunnerProblem() {
  const t = useTexts();
  return ({ state, runner }: Pick<Run, "state" | "runner">) => {
    if (!runner?.problem || isRunOver(state)) return "";
    const known = PROBLEMS.find((word) => word === runner.problem);
    return known ? t(`runs.runner.problem.${known}`) : runner.problem;
  };
}

/**
 * What the user may do with a run on a runner; undefined for others. Only whoever has started it may let it go on,
 * because it works with their rights; `manage` is whether they lead the project and may stop it.
 */
export function useRunnerControl(onDone: () => void) {
  const { api, me } = useProjects();
  const all = useMemo<RunControl>(() => {
    const act = (action: "pause" | "resume" | "cancel") => async (id: string) => {
      // It may have changed in the meantime, so the page is loaded again after a failure, too.
      await api.controlRun(id, action).finally(onDone);
    };
    return { pause: act("pause"), resume: act("resume"), cancel: act("cancel") };
  }, [api, onDone]);
  return ({ runner, state, user_id }: Run, manage: boolean): Partial<RunControl> | undefined => {
    if (!runner || isRunOver(state) || runner.wanted === "cancel") return undefined;
    const isOwn = user_id === me.id;
    if (!isOwn && !manage) return undefined;
    const isTold = runner.wanted === "pause";
    return {
      cancel: all.cancel,
      pause: isTold ? undefined : all.pause,
      resume: isOwn ? all.resume : undefined,
    };
  };
}

/** The agent of a step waits for an answer of the user. */
export function AsksBadge() {
  const t = useTexts();
  return <Badge state={RUN_STATES.waiting}>{t("runs.asks")}</Badge>;
}

/** `goesOn` is false when the run stands still, and with it the step that was at work. */
export function RecordBadge(props: { record: RunRecord; goesOn: boolean; asks?: readonly string[] }) {
  const { record, goesOn, asks } = props;
  const t = useTexts();
  if (goesOn && record.state === "running" && asks?.includes(record.step)) return <AsksBadge />;
  const state = record.state === "running" && !goesOn ? "paused" : record.state;
  return <Badge state={RUN_STATES[state]}>{t(`runs.stepState.${state}`)}</Badge>;
}

/** The runs of a workflow on the computer of the user, those of all with null. */
export function useLocalRuns(workflow: string | null): LocalRun[] {
  const { workflows } = useProjects();
  const [runs, setRuns] = useState<LocalRun[]>([]);
  useEffect(() => {
    setRuns([]);
    return workflows?.watchRuns(workflow, setRuns);
  }, [workflows, workflow]);
  return runs;
}

/** Costs in US dollars, exact enough for the small ones. */
export function useCosts() {
  const t = useTexts();
  const { language } = useProjects();
  return useCallback(
    (records: readonly { tokens?: number | null; cost?: number | null }[]) => {
      const sum = (key: "tokens" | "cost") => records.reduce((all, record) => all + (record[key] ?? 0), 0);
      const [tokens, cost] = [sum("tokens"), sum("cost")];
      const number = (value: number, digits: number) =>
        new Intl.NumberFormat(language, { maximumFractionDigits: digits }).format(value);
      return [
        ...(tokens > 0 ? [t("runs.tokens", { count: number(tokens, 0) })] : []),
        ...(cost > 0 ? [t("runs.cost", { cost: number(cost, cost < 0.1 ? 4 : 2) })] : []),
      ].join(" · ");
    },
    [t, language],
  );
}
