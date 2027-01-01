// A made-up workflow with its agents and a run, for the stories and tests.
import { Button, Checkbox, Select } from "@uxmichael/glut";
import type { LocalRun, WorkflowTool } from "./context.tsx";
import type {
  Definition,
  OpenRun,
  OpenWorkflow,
  ProjectWorkflows,
  RunnerState,
  RunQuestion,
  RunRecord,
  Trial,
  TrialReply,
  WorkflowAgent,
  WorkflowProposal,
  Schedule,
} from "./workflows.ts";

const DATE = "2026-12-29T10:00:00Z";
const project = { id: "x1", name: "Online applications" };

const agent = (id: string, name: string, description: string, definition: Partial<WorkflowAgent["definition"]>) => ({
  id,
  name,
  description,
  definition: { role: `You are the ${name.toLowerCase()} of the team.`, mode: "code" as const, model: null, ...definition },
  version: 1,
  updated_at: DATE,
});
export const AGENTS: WorkflowAgent[] = [
  agent("a1", "Architect", "Plans changes before anybody writes code", { mode: "ask", model: "local/qwen3-coder" }),
  agent("a2", "Developer", "Writes code and its tests", { model: "local/qwen3-coder" }),
  agent("a4", "Planner", "Proposes milestones and stories", { mode: "ask", project: "read" }),
  agent("a3", "Reviewer", "Looks for mistakes", {
    mode: "ask",
    servers: [{ name: "issues", command: "npx", args: ["issue-server"], env: ["ISSUE_TOKEN"] }],
  }),
];

export const DEFINITION: Definition = {
  format: 1,
  start: { x: 24, y: 166 },
  max_rounds: 3,
  steps: [
    { id: "plan", kind: "agent", name: "Plan", x: 200, y: 140, agent: "a1", task: "Plan this: {{input}}", retry: false },
    { id: "code", kind: "agent", name: "Code", x: 520, y: 40, agent: "a2", task: "Do what the plan says.\n\n{{Plan}}", retry: true },
    { id: "docs", kind: "agent", name: "Handbook", x: 520, y: 240, agent: "a2", task: "Describe the change for users.", retry: false },
    { id: "review", kind: "agent", name: "Review", x: 840, y: 140, agent: "a3", task: "Check {{Code}}. End with OK or with what is wrong.", retry: false },
    { id: "fine", kind: "decision", name: "All fine?", x: 1160, y: 140, by: "rules", agent: null, task: "" },
    { id: "release", kind: "approval", name: "Release", x: 1480, y: 140, task: "Shall this go live?" },
  ],
  lines: [
    { id: "l1", from: "start", to: "plan" },
    { id: "l2", from: "plan", to: "code" },
    { id: "l3", from: "plan", to: "docs" },
    { id: "l4", from: "code", to: "review" },
    { id: "l5", from: "docs", to: "review" },
    { id: "l6", from: "review", to: "fine" },
    { id: "l7", from: "fine", to: "release", rule: { test: "contains", text: "OK" } },
    { id: "l8", from: "fine", to: "code", name: "Again" },
  ],
};

export const WORKFLOW: OpenWorkflow = {
  id: "w1",
  name: "Build a feature",
  description: "From the wish to the release",
  definition: DEFINITION,
  version: 7,
  updated_at: DATE,
  author: "Ada Lovelace",
  project,
  work: true,
};
const { project: _, work: __, ...SAVED } = WORKFLOW;
export const WORKFLOWS: ProjectWorkflows = {
  project,
  work: true,
  project_access: true,
  agents: AGENTS,
  workflows: [
    SAVED,
    {
      ...SAVED,
      id: "w2",
      name: "Fix a bug",
      description: "",
      version: 1,
      definition: { ...DEFINITION, steps: DEFINITION.steps.slice(0, 2), lines: DEFINITION.lines.slice(0, 1) },
    },
  ],
};

const at = Date.parse(DATE) / 1000;
const done = { state: "done" as const, started_at: at, finished_at: at + 60, tokens: 12_400, cost: 0.03 };
export const RUN: OpenRun = {
  id: "r1",
  workflow_id: "w1",
  workflow_version: 7,
  user_id: "u1",
  user: "Ada Lovelace",
  state: "waiting",
  task: "Applicants can save a draft.",
  started_at: DATE,
  updated_at: DATE,
  records: [
    { ...done, step: "plan", round: 1, name: "Plan", model: "local/qwen3-coder", result: "1. Table for drafts\n2. Button **Save draft**" },
    { ...done, step: "code", round: 1, name: "Code", model: "local/qwen3-coder", result: "Added `drafts.rs` and its tests." },
    { ...done, step: "docs", round: 1, name: "Handbook", result: "New chapter *Drafts*." },
    { ...done, step: "review", round: 1, name: "Review", result: "The button has no label for screen readers." },
    { ...done, step: "fine", round: 1, name: "All fine?", ways: ["l8"], result: "The button has no label." },
    { ...done, step: "code", round: 2, name: "Code", result: "The button has a label now." },
    { ...done, step: "review", round: 2, name: "Review", result: "OK" },
    { ...done, step: "fine", round: 2, name: "All fine?", ways: ["l7"], result: "OK" },
    { step: "release", round: 1, name: "Release", state: "waiting", message: "Shall this go live?", started_at: at + 300 },
  ],
};

// On a runner

const planner: Definition = {
  ...DEFINITION,
  steps: [
    { id: "plan", kind: "agent", name: "Stories", x: 200, y: 140, agent: "a5", task: "Create the stories for {{input}}", retry: false },
    { id: "check", kind: "approval", name: "Check", x: 520, y: 140, task: "Do the stories fit?" },
  ],
  lines: [
    { id: "l1", from: "start", to: "plan" },
    { id: "l2", from: "plan", to: "check" },
  ],
};
const PLANNER: OpenWorkflow = { ...WORKFLOW, id: "w3", name: "Plan the project", description: "", definition: planner, version: 1 };
const { project: ___, work: ____, ...SAVED_PLANNER } = PLANNER;
const RUNNER: RunnerState = { name: "office", claimed: true, wanted: "run", problem: "" };
export const SERVER_RUN: OpenRun = {
  ...RUN,
  id: "s1",
  workflow_id: "w3",
  workflow_version: 1,
  user_id: "1",
  state: "running",
  task: "Residents apply online.",
  records: [{ step: "plan", round: 1, name: "Stories", state: "running", started_at: at }],
  runner: RUNNER,
};
const { records: _____, ...LISTED } = SERVER_RUN;
const asked = {
  run_id: "s1",
  workflow_id: "w3",
  workflow: "Plan the project",
  project_id: "x1",
  project: project.name,
  round: 1,
  asked_at: DATE,
};
export const PERMISSION: RunQuestion = {
  ...asked,
  id: "q1",
  step: "plan",
  kind: "permission",
  question: {
    title: "Tool call: project/create_items",
    input: {
      board: "Application form",
      items: [
        { title: "Save a draft", description: "Applicants go on later.", priority: "must", milestone: "Beta" },
        { title: "Upload a certificate", kind: "task", lane: "ready" },
      ],
    },
    options: [
      { optionId: "allow_once", name: "Allow", kind: "allow_once" },
      { optionId: "reject_once", name: "Reject", kind: "reject_once" },
    ],
  },
};
export const APPROVAL: RunQuestion = {
  ...asked,
  id: "q2",
  run_id: "s2",
  step: "check",
  kind: "approval",
  question: { name: "Check", message: "Do the **stories** fit?" },
};
export const FORM: RunQuestion = {
  ...asked,
  id: "q3",
  step: "plan",
  kind: "form",
  question: {
    agent: "Planner",
    form: {
      title: "What comes first?",
      parts: [
        { component: "Text", text: "Two parts are left.\u202e" },
        { component: "BarChart", label: "Days", bars: [{ label: "Drafts", value: 2 }, { label: "Upload", value: 5 }] },
        {
          component: "ChoicePicker",
          id: "first",
          label: "First part",
          options: [{ label: "Drafts", value: "drafts" }, { label: "Upload", value: "upload" }],
          required: true,
        },
        { component: "TextField", id: "days", label: "Days", variant: "number", value: "5" },
      ],
    },
  },
};
/** A server with a runner for the project. */
export const RUNNER_ROUTES = {
  "GET /api/v1/projects/x1/workflows": () => ({
    body: {
      ...WORKFLOWS,
      runners: [{ id: "n1", name: "office", online: true }],
      agents: [...AGENTS, agent("a5", "Project planner", "Creates stories", { mode: "ask", project: "write" })],
      workflows: [...WORKFLOWS.workflows, SAVED_PLANNER],
    },
  }),
  "GET /api/v1/workflows/w3": () => ({ body: PLANNER }),
  "GET /api/v1/workflows/w3/versions/1": () => ({ body: planner }),
  "GET /api/v1/workflows/w3/runs": () => ({
    body: [
      LISTED,
      { ...LISTED, id: "s2", state: "waiting" },
      { ...LISTED, id: "s3", task: "", runner: { ...RUNNER, name: null, claimed: false } },
      { ...LISTED, id: "s4", state: "failed", runner: { ...RUNNER, claimed: false, problem: "cost" } },
    ],
  }),
  "GET /api/v1/runs/s1": () => ({ body: SERVER_RUN }),
  "GET /api/v1/questions": () => ({ body: [PERMISSION, APPROVAL] }),
};

const schedule: Schedule = {
  id: "h1",
  workflow_id: "w1",
  user_id: "1",
  user: "Ada Lovelace",
  task: "What is new since yesterday?",
  days: [1, 2, 3, 4, 5],
  time: "07:30",
  time_zone: "Europe/Berlin",
  next_at: "2027-01-04T06:30:00Z",
  last_at: "2027-01-01T06:30:00Z",
  problem: "",
  workflow_version: 6,
  outdated: true,
};
export const SCHEDULES: Schedule[] = [
  schedule,
  {
    ...schedule,
    id: "h2",
    user_id: "2",
    user: "Bob Miller",
    task: "",
    days: [6],
    time: "18:00",
    problem: "busy",
    outdated: false,
  },
  { ...schedule, id: "h3", days: [1, 3], next_at: null, problem: "rights", outdated: false },
];
/** Workflows that start by themselves. */
export const SCHEDULE_ROUTES = {
  ...RUNNER_ROUTES,
  "GET /api/v1/projects/x1/workflows": () => ({
    body: { ...WORKFLOWS, runners: [{ id: "n1", name: "office", online: true }], schedules: SCHEDULES },
  }),
};

const REPOSITORY = "github.com/shop/app";
/** The runner has the files of the project, and a run has ended with a branch. */
export const CHECKOUT_ROUTES = {
  ...RUNNER_ROUTES,
  "GET /api/v1/projects/x1/workflows": () => ({
    body: { ...WORKFLOWS, runners: [{ id: "n1", name: "office", online: true, repository: REPOSITORY }] },
  }),
  "GET /api/v1/runs/r1": () => ({
    body: {
      ...RUN,
      state: "done",
      records: RUN.records.map((record) => ({ ...record, state: "done" as const })),
      runner: { ...RUNNER, claimed: false, repository: REPOSITORY, branch: "persuader/build-a-feature-0a1b2c3d4e5f" },
    },
  }),
};

/** A trial run of `DEFINITION`: it waits at the release, and "OK" as the answer of the review leads there. */
export function fakeTrial(input: string, given: readonly TrialReply[]): Trial {
  const said = (step: string, name: string) => {
    const reply = given.find((reply) => reply.step === step && reply.kind === "answer");
    return reply?.kind === "answer" ? reply.text : `[${name} 1]`;
  };
  const release = given.find(({ step }) => step === "release");
  const step = (id: string, name: string, more: Partial<RunRecord> = {}): RunRecord => ({
    step: id,
    round: 1,
    name,
    state: "done",
    result: said(id, name),
    started_at: at,
    finished_at: at,
    ...more,
  });
  return {
    state: release ? "done" : "waiting",
    records: [
      step("plan", "Plan"),
      step("code", "Code"),
      step("docs", "Handbook"),
      step("review", "Review"),
      step("fine", "All fine?", { ways: ["l7"], result: "" }),
      release
        ? step("release", "Release", { result: "", ways: [] })
        : step("release", "Release", { state: "waiting", result: "", message: "Shall this go live?", finished_at: null }),
    ],
    told: [
      { step: "plan", round: 1, prompt: `You are the architect of the team.\n\n# Task\n\nPlan this: ${input}` },
      { step: "code", round: 1, prompt: `# Task\n\nDo what the plan says.\n\n${said("plan", "Plan")}` },
      { step: "review", round: 1, prompt: `# Task\n\nCheck ${said("code", "Code")}. End with OK or with what is wrong.` },
    ],
  };
}

/** What a model proposes after the trial of the stories: a check of the texts by a new agent, and no handbook. */
export const PROPOSAL: WorkflowProposal = {
  note: "The translator checks the texts before the review. Please look at its role.",
  agents: [
    {
      id: "new1",
      name: "Translator",
      description: "Checks texts in all languages",
      definition: { role: "You check that all texts exist in German and English.", mode: "ask", project: "read" },
    },
  ],
  definition: {
    ...DEFINITION,
    steps: [
      ...DEFINITION.steps.filter(({ id }) => id !== "docs"),
      { id: "texts", kind: "agent", name: "Texts", x: 0, y: 0, agent: "new1", task: "Check the texts of {{Code}}.", retry: false },
    ],
    lines: [
      ...DEFINITION.lines.filter(({ id }) => id !== "l3" && id !== "l5"),
      { id: "l9", from: "code", to: "texts" },
      { id: "l10", from: "texts", to: "review" },
    ],
  },
  model: "local/qwen3-coder",
  tokens: 3120,
  cost: null,
};

/** What the workbench adds, with runs that do not change. */
export const fakeTool = (runs: LocalRun[] = [], calls: unknown[][] = []): WorkflowTool => {
  const note =
    (name: string) =>
    async (...values: unknown[]) =>
      void calls.push([name, ...values]);
  return {
    ModelField: ({ id, describedBy, value, onChange }) => (
      <Select
        id={id}
        aria-describedby={describedBy}
        value={value ?? ""}
        onChange={({ target }) => onChange(target.value || null)}
      >
        <option value="">Usual model</option>
        <option value="local/qwen3-coder">local/qwen3-coder</option>
      </Select>
    ),
    StartForm: ({ onStarted }) => (
      <div className="p-stack">
        <Checkbox>In a folder of its own</Checkbox>
        <Button variant="primary" purpose="start" onClick={() => onStarted("r1")}>
          Go
        </Button>
      </div>
    ),
    watchRuns: (workflow, onRuns) => {
      onRuns(runs.filter((run) => workflow === null || run.workflow_id === workflow));
      return () => {};
    },
    pause: note("pause"),
    resume: note("resume"),
    cancel: note("cancel"),
    decide: note("decide"),
    Activity: () => <p className="p-muted">Reads files</p>,
    tryOut: async (all, workflow, input, given) => {
      calls.push(["tryOut", workflow, input, given, all]);
      return fakeTrial(input, given);
    },
    draft: async (all, workflow, wish, model, about) => {
      calls.push(["draft", workflow, wish, model, about, all]);
      return PROPOSAL;
    },
  };
};

const v1 = "GET /api/v1";
export const WORKFLOW_ROUTES = {
  [`${v1}/projects/x1/workflows`]: () => ({ body: WORKFLOWS }),
  [`${v1}/workflows/w1`]: () => ({ body: WORKFLOW }),
  [`${v1}/workflows/w1/versions`]: () => ({
    body: [7, 6].map((version) => ({ version, author: "Ada Lovelace", created_at: DATE })),
  }),
  [`${v1}/workflows/w1/versions/7`]: () => ({ body: DEFINITION }),
  [`${v1}/workflows/w1/versions/6`]: () => ({ body: { ...DEFINITION, max_rounds: 9 } }),
  [`${v1}/workflows/w1/runs`]: () => ({ body: [RUN] }),
  [`${v1}/runs/r1`]: () => ({ body: RUN }),
};
