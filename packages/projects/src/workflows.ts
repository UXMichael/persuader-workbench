// Workflows of agents: their format, what is missing in one, and how it changes. The format and the rules are those of
// the crate `persuader-workflows` of persuader-server, which checks again before a workflow is saved and before it runs.
import type { Named } from "./api.ts";

export const START = "start";
/** Stands in a text for what the user enters when starting a run. */
export const INPUT = "input";
export const FORMAT = 1;
export const MAX_ROUNDS = 100;

export interface Position {
  x: number;
  y: number;
}

export type StepKind = "agent" | "decision" | "approval" | "workflow";
export const STEP_KINDS: readonly StepKind[] = ["agent", "decision", "approval", "workflow"];

interface StepBase extends Position {
  id: string;
  /** Texts insert the result of the step with `{{name}}`. */
  name: string;
  /** What the step does, or the question to a person. */
  task: string;
}
export interface AgentStep extends StepBase {
  kind: "agent";
  agent: string | null;
  /** Runs once more by itself after it failed. */
  retry: boolean;
}
export interface DecisionStep extends StepBase {
  kind: "decision";
  by: "rules" | "agent";
  agent: string | null;
}
export interface ApprovalStep extends StepBase {
  kind: "approval";
}
export interface WorkflowStep extends StepBase {
  kind: "workflow";
  workflow: string | null;
}
export type FlowStep = AgentStep | DecisionStep | ApprovalStep | WorkflowStep;

export type Rule =
  | { test: "contains" | "lacks"; text: string; step?: string | null }
  | { test: "round"; at_least: number };

export interface FlowLine {
  id: string;
  /** The id of a step, or `START`. */
  from: string;
  to: string;
  name?: string;
  /** After a decision by rules; the line without one is for everything else. */
  rule?: Rule | null;
  /** After an approval; without it for approved. */
  outcome?: "approved" | "returned" | null;
}

export interface Definition {
  format: number;
  start: Position;
  steps: FlowStep[];
  lines: FlowLine[];
  /** How often a step may run in one run. */
  max_rounds: number;
}

export const PROJECT_ACCESS = ["none", "read", "write"] as const;
export type ProjectAccess = (typeof PROJECT_ACCESS)[number];
/** The name of the MCP server that gives an agent the tools for the project; no other may have it then. */
export const PROJECT_SERVER = "project";

/** It never holds a secret, only the names of the environment variables that do. */
export type AgentServer = { name: string } & (
  | { command: string; args?: string[]; env?: string[] }
  | { url: string; token_env?: string | null }
);

export interface AgentDefinition {
  role: string;
  /** From the model library of whoever runs it; without it their usual one. */
  model?: string | null;
  mode: "code" | "ask";
  /** What it may do with the boards, work items and milestones of the project; nothing without the key. */
  project?: ProjectAccess;
  servers?: AgentServer[];
}

export interface WorkflowAgent extends Named {
  description: string;
  definition: AgentDefinition;
  version: number;
  updated_at: string;
}

export interface Workflow extends Named {
  description: string;
  definition: Definition;
  version: number;
  updated_at: string;
  /** Who saved this version, null when the user is gone. */
  author: string | null;
}

export interface OpenWorkflow extends Workflow {
  project: Named;
  /** Whether the user may change and run it. */
  work: boolean;
}

export interface ProjectWorkflows {
  project: Named;
  work: boolean;
  /** Whether the server knows `AgentDefinition.project`; those before version 0.21 do not. */
  project_access?: boolean;
  agents: WorkflowAgent[];
  workflows: Workflow[];
  /** Those that may run the workflows of the project. Servers before version 0.25 do not send it. */
  runners?: Runner[];
  /** The computers of the user on which an application works off runs. Older servers do not send it. */
  computers?: Runner[];
  /** Runs that start by themselves. Servers before version 0.35 do not send it. */
  schedules?: Schedule[];
}

/** When a workflow starts by itself, on a runner. */
export interface Schedule {
  id: string;
  workflow_id: string;
  /** Whose rights its runs have, and who answers their questions. */
  user_id: string;
  user: string;
  task: string;
  /** From 1 (Monday) to 7. */
  days: number[];
  /** Such as `07:30`, on the clock of the time zone. */
  time: string;
  time_zone: string;
  /** Null while it is paused. */
  next_at: string | null;
  last_at: string | null;
  /** Why the last time had no run: `busy`, `no_runner`, `rights`, or "". */
  problem: string;
  workflow_version: number;
  /** The workflow or one of its agents was changed since; it runs the old ones. */
  outdated: boolean;
}

export interface ScheduleDraft extends Pick<Schedule, "task" | "days" | "time" | "time_zone"> {
  /** That of the workflow which the user has seen: the schedule takes it over. Needed for a new one. */
  version?: number;
}

/** A program beside the server that runs workflows. */
export interface Runner extends Named {
  online: boolean;
  /** The Git repository it has for the project; "" without one, missing with an older server. */
  repository?: string;
}

/** The agents that a run of a workflow uses, also in the workflows inside of it. */
export function agentsOf(root: string, { workflows, agents }: Pick<ProjectWorkflows, "workflows" | "agents">) {
  const seen = new Set<string>();
  const used = new Set<string>();
  const open = [root];
  for (let id = open.pop(); id !== undefined; id = open.pop()) {
    if (seen.has(id)) continue;
    seen.add(id);
    for (const step of workflows.find((workflow) => workflow.id === id)?.definition.steps ?? []) {
      if (step.kind === "workflow" && step.workflow) open.push(step.workflow);
      if ("agent" in step && step.agent && (step.kind !== "decision" || step.by === "agent")) used.add(step.agent);
    }
  }
  return agents.filter(({ id }) => used.has(id));
}

export interface WorkflowVersion {
  version: number;
  author: string | null;
  created_at: string;
}

export type RunState = "running" | "paused" | "waiting" | "failed" | "done" | "cancelled";
export const isRunOver = (state: RunState) => state === "done" || state === "cancelled";

/** One time that a step ran. */
export interface RunRecord {
  /** The id of the step; inside of another workflow with those around it, as in `build:1/test`. */
  step: string;
  round: number;
  name: string;
  state: "running" | "waiting" | "done" | "failed";
  result?: string;
  /** The ids of the lines along which it went on, when it did not take all. */
  ways?: string[] | null;
  message?: string;
  model?: string | null;
  tokens?: number | null;
  /** In US dollars. */
  cost?: number | null;
  /** Seconds since 1970. */
  started_at: number;
  finished_at?: number | null;
}

export interface Run {
  id: string;
  workflow_id: string;
  workflow_version: number;
  user_id: string | null;
  user: string | null;
  state: RunState;
  /** What the user entered. */
  task: string;
  started_at: string;
  updated_at: string;
  /** Without it the run is on the computer of a user. */
  runner?: RunnerState | null;
}
export interface OpenRun extends Run {
  records: RunRecord[];
}

/** Where a run is that belongs to a runner. */
export interface RunnerState {
  /** The one that has it, or had it last. */
  name: string | null;
  /** Whether one has it now; a run that is `running` without one waits for it. */
  claimed: boolean;
  /** What the runner has been told and may not have done yet. */
  wanted: "run" | "pause" | "cancel";
  /** Why it does not go on: a word such as `lost`, or a text; "" without a reason. */
  problem: string;
  /** Where the branch is; null or missing while the run has not changed any files. */
  repository?: string | null;
  /** The branch with the changes of the agents. */
  branch?: string | null;
  /** A schedule has started it. */
  scheduled?: boolean;
}

/** What an agent on a runner wants to do and may not without an answer. */
export interface PermissionRequest {
  title: string;
  input?: unknown;
  /** Such as the change of a file. */
  content?: unknown;
  /** The member of a team that asks. */
  agent?: string | null;
  options: { optionId: string; name: string; kind: string }[];
}

/** What an agent asks with the tool `ask_user`; the format is form.rs of the crate persuader-workflows. */
export interface AgentForm {
  title: string;
  parts: AgentFormPart[];
}
type Needed = { required?: boolean };
export type AgentFormPart =
  | { component: "Text"; text: string }
  | { component: "Stat"; label: string; value: string; detail?: string }
  | { component: "BarChart"; label: string; bars: { label: string; value: number }[] }
  | ({ component: "TextField"; id: string; label: string; variant?: "shortText" | "longText" | "number"; value?: string; placeholder?: string } & Needed)
  | { component: "CheckBox"; id: string; label: string; value?: boolean }
  | ({
      component: "ChoicePicker";
      id: string;
      label: string;
      variant?: "mutuallyExclusive" | "multipleSelection";
      options: { label: string; value: string }[];
      value?: string[];
    } & Needed)
  /** Only days, such as `2027-03-31`. */
  | ({ component: "DateTimeInput"; id: string; label: string; value?: string } & Needed);
/** The answers by the id of their part, or null when the user does not want to answer. */
export type FormAnswer = Readonly<Record<string, string | number | boolean | readonly string[]>> | null;
export interface FormRequest {
  form: AgentForm;
  /** The member of a team that asks. */
  agent?: string | null;
}

/** A question of a run on a runner to the signed-in user. */
export type RunQuestion = {
  id: string;
  run_id: string;
  workflow_id: string;
  workflow: string;
  project_id: string;
  project: string;
  /** Those of its record. */
  step: string;
  round: number;
  asked_at: string;
} & (
  | { kind: "approval"; question: { name: string; message?: string | null } }
  | { kind: "permission"; question: PermissionRequest }
  | { kind: "form"; question: FormRequest }
);
/** Whether an agent asks in the middle of its work. An approval is a step of its own. */
export const isOfAgent = ({ kind }: RunQuestion) => kind !== "approval";
/** `option` null rejects. */
export type RunAnswer = { approved: boolean; note: string } | { option: string | null } | { values: FormAnswer };

// Trying out

/** What the user says in place of an agent or as themselves. `line` is the id of the way that the agent would choose. */
export type TrialReply = { step: string; round: number } & (
  | { kind: "answer"; text: string }
  | { kind: "way"; line: string }
  | { kind: "approval"; approved: boolean; note: string }
);

/** How far a workflow gets with the replies so far. `waiting` records are decisions that the user has to make. */
export interface Trial {
  state: RunState;
  records: RunRecord[];
  /** What each agent would be told. */
  told: { step: string; round: number; prompt: string }[];
}

/** An agent that a model proposes. Its id only stands in the drawing until the agent exists. */
export type ProposedAgent = Omit<WorkflowAgent, "version" | "updated_at">;

/** What a model proposes for a workflow. All its texts are plain text. */
export interface WorkflowProposal {
  note: string;
  /** Those that the project does not have yet. */
  agents: ProposedAgent[];
  /** Can be saved, but may have gaps. New steps have no place yet. */
  definition: Definition;
  model: string;
  tokens: number;
  cost: number | null;
}

// What is missing

export type ProblemCode =
  | "bad_name"
  | "same_name"
  | "no_start"
  | "unreachable"
  | "no_agent"
  | "no_task"
  | "no_workflow"
  | "unknown_step"
  | "few_ways"
  | "unnamed_way"
  | "no_otherwise"
  | "empty_rule"
  | "no_approved";
/** It cannot even be saved with these. */
const FAULTS: readonly ProblemCode[] = ["bad_name", "same_name"];
export const isFault = ({ code }: Problem) => FAULTS.includes(code);

export interface Problem {
  /** The id of a step or line, or `START`. */
  at: string;
  code: ProblemCode;
  /** Such as the name that no step has. */
  about?: string;
}

/** The names between `{{` and `}}`. */
export const placeholders = (text: string) =>
  [...text.matchAll(/\{\{([^{}\n]+)\}\}/g)].map((match) => match[1]!.trim()).filter((name) => name !== "");
export const placeholder = (name: string) => `{{${name}}}`;

const sameWord = (one: string, other: string) => one.trim().toLowerCase() === other.trim().toLowerCase();

export function problemsOf({ steps, lines }: Definition): Problem[] {
  const problems: Problem[] = [];
  const add = (at: string, code: ProblemCode, about?: string) => problems.push({ at, code, about });
  const linesFrom = (id: string) => lines.filter(({ from }) => from === id);

  const reachable = new Set<string>();
  const open = [START];
  for (let id = open.pop(); id !== undefined; id = open.pop()) {
    for (const { to } of linesFrom(id)) {
      if (!reachable.has(to)) open.push(to);
      reachable.add(to);
    }
  }
  if (linesFrom(START).length === 0) add(START, "no_start");

  for (const [index, step] of steps.entries()) {
    const name = step.name.trim();
    if (name === "" || name.length > 80 || /[{}\n]/.test(name)) add(step.id, "bad_name");
    else if (sameWord(name, INPUT) || steps.slice(0, index).some((other) => sameWord(other.name, name))) {
      add(step.id, "same_name", name);
    }
    if (!reachable.has(step.id)) add(step.id, "unreachable");
    for (const used of placeholders(step.task)) {
      if (used !== INPUT && !steps.some((other) => sameWord(other.name, used))) add(step.id, "unknown_step", used);
    }
    const ways = linesFrom(step.id);
    if (step.kind === "agent") {
      if (!step.agent) add(step.id, "no_agent");
      if (step.task.trim() === "") add(step.id, "no_task");
    } else if (step.kind === "workflow") {
      if (!step.workflow) add(step.id, "no_workflow");
    } else if (step.kind === "approval") {
      if (ways.length > 0 && ways.every(({ outcome }) => outcome === "returned")) add(step.id, "no_approved");
    } else {
      if (step.by === "agent" && !step.agent) add(step.id, "no_agent");
      if (ways.length < 2) add(step.id, "few_ways");
      if (step.by === "agent") {
        for (const [index, way] of ways.entries()) {
          const taken = ways.slice(0, index).some((other) => sameWord(other.name ?? "", way.name ?? ""));
          if (!way.name?.trim() || taken) add(way.id, "unnamed_way");
        }
      } else {
        if (ways.filter(({ rule }) => !rule).length !== 1) add(step.id, "no_otherwise");
        for (const { id, rule } of ways) {
          if (!rule || rule.test === "round") continue;
          if (rule.text.trim() === "") add(id, "empty_rule");
          else if (rule.step && !steps.some((other) => other.id === rule.step)) add(id, "unknown_step");
        }
      }
    }
  }
  return problems;
}

// Changes. Each gives a new definition.

const newId = () => crypto.randomUUID().slice(0, 8);

export const emptyDefinition = (): Definition => ({
  format: FORMAT,
  start: { x: 40, y: 120 },
  steps: [],
  lines: [],
  max_rounds: 5,
});

/** A name that no step has: "Agent", "Agent 2", ... */
export const freeName = (steps: readonly FlowStep[], name: string) =>
  freeWord(
    steps.map((step) => step.name),
    name,
  );

export function freeWord(taken: readonly string[], word: string): string {
  for (let number = 1; ; number++) {
    const next = number === 1 ? word : `${word} ${number}`;
    if (!taken.some((other) => sameWord(other, next))) return next;
  }
}

export function newStep(kind: StepKind, name: string, { x, y }: Position): FlowStep {
  const base = { id: newId(), name, x, y, task: "" };
  if (kind === "agent") return { ...base, kind, agent: null, retry: false };
  if (kind === "decision") return { ...base, kind, by: "rules", agent: null };
  if (kind === "approval") return { ...base, kind };
  return { ...base, kind, workflow: null };
}

/** Draws a line; there is at most one between two steps. */
export function connected(definition: Definition, from: string, to: string): Definition {
  if (definition.lines.some((line) => line.from === from && line.to === to)) return definition;
  return { ...definition, lines: [...definition.lines, { id: newId(), from, to }] };
}

/** With the lines to it and from it. */
export const withoutStep = (definition: Definition, id: string): Definition => ({
  ...definition,
  steps: definition.steps.filter((step) => step.id !== id),
  lines: definition.lines.filter(({ from, to }) => from !== id && to !== id),
});

export const withoutLine = (definition: Definition, id: string): Definition => ({
  ...definition,
  lines: definition.lines.filter((line) => line.id !== id),
});

export const withLine = (definition: Definition, line: FlowLine): Definition => ({
  ...definition,
  lines: definition.lines.map((other) => (other.id === line.id ? line : other)),
});

/** A new name also replaces the old one in the texts that insert the result of the step. */
export function withStep(definition: Definition, step: FlowStep): Definition {
  const before = definition.steps.find(({ id }) => id === step.id);
  const steps = definition.steps.map((other) => (other.id === step.id ? step : other));
  const isRenamed = before && before.name.trim() !== step.name.trim();
  // While somebody types, a name can be one that cannot be found again.
  const isUsable = (name: string) => name.trim() !== "" && !/[{}\n]/.test(name);
  if (!isRenamed || !isUsable(before.name) || !isUsable(step.name)) return { ...definition, steps };
  const task = (text: string) =>
    text.replace(/\{\{([^{}\n]+)\}\}/g, (whole, name: string) =>
      sameWord(name, before.name) ? placeholder(step.name.trim()) : whole,
    );
  return { ...definition, steps: steps.map((other) => ({ ...other, task: task(other.task) })) };
}

export const isSameDefinition = (one: Definition, other: Definition) => JSON.stringify(one) === JSON.stringify(other);
