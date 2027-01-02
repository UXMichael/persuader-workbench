// A made-up persuader-server for the stories and tests. It answers from the values below and keeps no changes.
import { useState, type ReactNode } from "react";
import {
  createApi,
  createCall,
  type Answer,
  type Artefact,
  type Decision,
  type Directory,
  type DocumentPage,
  type Me,
  type Member,
  type LinkedItem,
  type OpenBoard,
  type Milestone,
  type Overview,
  type Phase,
  type Project,
  type RoleHolder,
  type Team,
  type UnitDetails,
  type UnitRole,
  type UnitSummary,
  type WorkItem,
} from "./api.ts";
import { ProjectsProvider, type ProjectsContext } from "./context.tsx";
import { ProjectPages } from "./ProjectPages.tsx";
import { WORKFLOW_ROUTES } from "./testing.workflows.tsx";

const DATE = "2026-12-27T10:00:00Z";
export const ADA: Me = { id: "1", name: "Ada Lovelace", role: "admin" };
export const BOB: Me = { id: "2", name: "Bob Miller", role: "user" };
const EVE = { id: "3", name: "Eve Santos" };

const holder = (role: UnitRole, { id, name }: { id: string; name: string }): RoleHolder => ({
  role,
  id,
  name,
  active: true,
});
const members: Member[] = [
  { id: ADA.id, name: ADA.name, role: "lead", active: true },
  { id: BOB.id, name: BOB.name, role: "member", active: true },
];

export const TEAM: Team = {
  id: "t1",
  name: "Web",
  description: "Everything citizens see",
  version: 1,
  members,
  manage: true,
};

const unit = (values: Pick<UnitSummary, "id" | "name" | "kind"> & Partial<UnitSummary>): UnitSummary => ({
  description: "",
  version: 1,
  parent_id: null,
  parent: null,
  status: "running",
  phase: "initiating",
  priority: null,
  open: 0,
  done: 0,
  ...values,
});
const PORTFOLIO = unit({
  id: "f1",
  name: "Digital services",
  kind: "portfolio",
  description: "Everything citizens can do online",
});
const PROGRAMME = unit({
  id: "g1",
  name: "Citizen portal",
  kind: "programme",
  description: "One place for all applications",
  parent_id: PORTFOLIO.id,
  parent: { id: PORTFOLIO.id, name: PORTFOLIO.name, kind: "portfolio", open: true },
  phase: "executing",
  priority: 1,
});
const inProgramme = {
  parent_id: PROGRAMME.id,
  parent: { id: PROGRAMME.id, name: PROGRAMME.name, kind: "programme", open: true },
} as const;
const PROJECT = unit({
  id: "x1",
  name: "Online applications",
  kind: "project",
  description: "Residents apply without a visit to the office",
  ...inProgramme,
  phase: "planning",
  priority: 1,
  open: 7,
  done: 5,
});

export const OVERVIEW: Overview = {
  organisation: { roles: [holder("pfdg", ADA)], assign: ["pfdg", "pfso"] },
  create_portfolio: true,
  create_programme: true,
  create_programme_in: [PORTFOLIO.id],
  create_project_in: [PORTFOLIO.id, PROGRAMME.id],
  units: [
    PORTFOLIO,
    PROGRAMME,
    PROJECT,
    unit({ id: "x2", name: "Payments", kind: "project", ...inProgramme, status: "prioritised", priority: 2 }),
    unit({
      id: "x3",
      name: "Accessibility",
      kind: "project",
      parent_id: PORTFOLIO.id,
      parent: { id: PORTFOLIO.id, name: PORTFOLIO.name, kind: "portfolio", open: true },
      status: "suspended",
      phase: "executing",
      open: 3,
      done: 9,
    }),
    unit({ id: "x4", name: "Intranet", kind: "project", phase: "closing", open: 1, done: 24 }),
  ],
};

const artefact = (name: string, phase: Phase | null, values: Partial<Artefact> = {}): Artefact => ({
  artefact: name,
  phase,
  responsible: ["pm"],
  accountable: ["po"],
  log: false,
  required: false,
  document: null,
  ...values,
});
const written = {
  state: "approved",
  version: 2,
  author: BOB.name,
  updated_at: DATE,
  approved_version: 2,
  approver: ADA.name,
  approved_at: DATE,
} as const;

export const PROJECT_DETAILS: UnitDetails = {
  ...PROJECT,
  roles: [holder("po", ADA), holder("pm", BOB), holder("pct", EVE), holder("pct", BOB)],
  assign: ["po", "sp", "bm", "pm", "pma", "psc", "big", "ur", "pct", "cpm", "pst", "pso", "pqa"],
  manage: true,
  can_delete: true,
  steps: [
    { step: "advance", missing: ["project_work_plan"] },
    { step: "prioritise", missing: [] },
    { step: "suspend", missing: [] },
    { step: "terminate", missing: [] },
  ],
  documents: [
    artefact("project_initiation_request", "initiating", { responsible: ["bm"], document: written }),
    artefact("business_case", "initiating", { responsible: ["bm"], required: true, document: written }),
    artefact("project_charter", "initiating", { required: true, document: written }),
    artefact("project_handbook", "planning", {
      required: true,
      document: { ...written, state: "submitted", approved_version: null, approver: null, approved_at: null },
    }),
    artefact("project_work_plan", "planning", { required: true }),
    artefact("project_end_report", "closing", { required: true }),
    artefact("risk_log", null, { log: true, document: { ...written, state: "draft" } }),
    artefact("issue_log", null, { log: true }),
  ],
};
const parts = (unit: UnitSummary, values: Partial<UnitDetails>): UnitDetails => ({
  ...PROJECT_DETAILS,
  ...unit,
  steps: [],
  documents: [],
  ...values,
});
const PORTFOLIO_DETAILS = parts(PORTFOLIO, {
  roles: [holder("pfm", BOB)],
  assign: ["pfm", "pfsc"],
  documents: [artefact("portfolio_plan", null, { responsible: ["pfm"], accountable: ["pfsc", "pfdg"] })],
});
const PROGRAMME_DETAILS = parts(PROGRAMME, {
  roles: [holder("pgo", ADA), holder("pgm", BOB)],
  assign: ["pgo", "pgbm", "pgm", "pgsc", "pgso"],
  steps: [
    { step: "advance", missing: [] },
    { step: "suspend", missing: [] },
  ],
});

export const HANDBOOK: DocumentPage = {
  ...PROJECT_DETAILS.documents.find(({ artefact }) => artefact === "project_handbook")!,
  content: [
    "## Approach",
    "The team works in iterations of two weeks and shows the result to the **user representatives**.",
    "",
    "| Decision | Who |",
    "| --- | --- |",
    "| Scope | Project Owner |",
    "| Order of the work | Project Manager |",
    "",
    "- [x] Agree on the roles",
    "- [ ] Plan the first iteration",
  ].join("\n"),
  approved_content: "",
  can_write: true,
  can_approve: true,
};

const milestone = (values: Pick<Milestone, "id" | "name"> & Partial<Milestone>): Milestone => ({
  description: "",
  due: null,
  reached_at: null,
  version: 1,
  ...values,
});
const MILESTONES = [
  milestone({ id: "m1", name: "Concept approved", due: "2026-11-30", reached_at: DATE }),
  milestone({
    id: "m2",
    name: "First application online",
    description: "A resident can apply for a certificate from start to end",
    due: "2099-03-31",
  }),
  milestone({ id: "m3", name: "All offices", description: "Every office works with it" }),
];

export const PROJECT_ANSWER: Project = {
  ...PROJECT,
  updated_at: DATE,
  teams: [{ id: TEAM.id, name: TEAM.name, members }],
  boards: [
    { id: "b1", name: "Application form", project_id: PROJECT.id, team_id: TEAM.id, version: 1, open: 4, done: 5 },
    { id: "b2", name: "Operations", project_id: PROJECT.id, team_id: null, version: 1, open: 3, done: 0 },
  ],
  milestones: MILESTONES.map((milestone, index) => ({ ...milestone, open: [0, 4, 0][index]!, done: [3, 2, 0][index]! })),
  manage: true,
  work: true,
  can_delete: true,
};

const item = (number: number, title: string, values: Partial<WorkItem>): WorkItem => ({
  number,
  kind: "task",
  title,
  description: "",
  lane: "backlog",
  assignee_id: null,
  assignee: null,
  author: ADA.name,
  comments: 0,
  version: 1,
  created_at: DATE,
  updated_at: DATE,
  ...values,
});
const short = (board: [id: string, name: string], number: number, title: string, lane: LinkedItem["lane"]): LinkedItem => ({
  board_id: board[0],
  board: board[1],
  number,
  title,
  lane,
});
const FORM: [string, string] = ["b1", "Application form"];
const OPS: [string, string] = ["b2", "Operations"];
/** Nobody has begun them. */
const CANDIDATES = [
  short(FORM, 1, "Save a draft", "backlog"),
  short(FORM, 2, "Upload a certificate", "ready"),
  short(OPS, 3, "Move the mail server", "ready"),
];

export const BOARD: OpenBoard = {
  id: "b1",
  project_id: PROJECT.id,
  project: { id: PROJECT.id, name: PROJECT.name },
  name: "Application form",
  team_id: TEAM.id,
  version: 1,
  teams: [{ id: TEAM.id, name: TEAM.name, members }],
  roles: PROJECT_DETAILS.roles,
  items: [
    item(1, "Save a draft", {
      kind: "user_story",
      comments: 2,
      milestone_id: "m2",
      priority: "must",
      agent: "Claude",
      attachments: 2,
      predecessors: [
        short(FORM, 3, "Date is wrong in Safari", "in_progress"),
        short(FORM, 4, "Texts in plain language", "done"),
      ],
      successors: [],
    }),
    item(2, "Upload a certificate", { lane: "ready", priority: "should", assignee_id: ADA.id, assignee: ADA.name }),
    item(3, "Date is wrong in Safari", {
      lane: "in_progress",
      kind: "bug",
      priority: "could",
      assignee_id: EVE.id,
      assignee: EVE.name,
      successors: [short(FORM, 1, "Save a draft", "backlog")],
    }),
    item(4, "Texts in plain language", {
      lane: "done",
      priority: "wont",
      successors: [short(FORM, 1, "Save a draft", "backlog")],
    }),
  ],
  candidates: CANDIDATES,
  agents: ["Claude"],
  milestones: MILESTONES,
  manage: true,
  work: true,
};

/** Nobody is responsible for it; it belongs to all teams of the project. */
export const OPERATIONS: OpenBoard = {
  ...BOARD,
  id: "b2",
  name: "Operations",
  team_id: null,
  items: [
    item(1, "Renew the certificate", { lane: "review", assignee_id: ADA.id, assignee: ADA.name }),
    item(2, "Restore a backup", { lane: "in_progress", assignee_id: ADA.id, assignee: ADA.name }),
    item(3, "Move the mail server", { lane: "ready", assignee_id: BOB.id, assignee: BOB.name }),
  ],
};

const DIRECTORY: Directory = {
  people: [ADA, BOB, EVE].map(({ id, name }) => ({ id, name, email: null })),
  teams: [{ id: TEAM.id, name: TEAM.name }],
  units: [PORTFOLIO, PROGRAMME].map(({ id, name, kind }) => ({ id, name, kind })),
};
const decision = (id: string, decision: Decision["decision"], values: Partial<Decision> = {}): Decision => ({
  id,
  user: ADA.name,
  decision,
  artefact: null,
  status: "running",
  phase: "planning",
  note: "",
  created_at: DATE,
  ...values,
});

export type Routes = Record<string, (body: unknown) => Partial<Answer> | Promise<Partial<Answer>>>;

const v1 = "/api/v1";
const ROUTES: Routes = {
  ...WORKFLOW_ROUTES,
  [`GET ${v1}/directory`]: () => ({ body: DIRECTORY }),
  [`GET ${v1}/teams`]: () => ({ body: [TEAM] }),
  [`GET ${v1}/units`]: () => ({ body: OVERVIEW }),
  [`GET ${v1}/units/f1`]: () => ({ body: PORTFOLIO_DETAILS }),
  [`GET ${v1}/units/g1`]: () => ({ body: PROGRAMME_DETAILS }),
  [`GET ${v1}/units/x1`]: () => ({ body: PROJECT_DETAILS }),
  [`GET ${v1}/units/x1/decisions`]: () => ({
    body: [
      decision("3", "submit_document", { artefact: "project_handbook", user: BOB.name }),
      decision("2", "advance", { note: "The Business Case convinced the steering committee." }),
      decision("1", "start", { phase: "initiating" }),
    ],
  }),
  [`GET ${v1}/units/x1/documents/project_handbook`]: () => ({ body: HANDBOOK }),
  [`GET ${v1}/units/x1/documents/project_work_plan`]: () => ({
    body: { ...HANDBOOK, artefact: "project_work_plan", document: null, content: "" },
  }),
  [`GET ${v1}/projects`]: () => ({
    body: [
      PROJECT_ANSWER,
      { ...PROJECT_ANSWER, id: "x4", name: "Intranet", parent: null, phase: "closing", boards: [] },
    ],
  }),
  [`GET ${v1}/projects/x1`]: () => ({ body: PROJECT_ANSWER }),
  [`GET ${v1}/boards/b1`]: () => ({ body: BOARD }),
  [`GET ${v1}/boards/b2`]: () => ({ body: OPERATIONS }),
  [`GET ${v1}/boards/b1/items/1/comments`]: () => ({
    body: [{ id: "1", author_id: BOB.id, author: BOB.name, text: "For how long do we keep it?", created_at: DATE }],
  }),
  [`GET ${v1}/boards/b1/items/1/attachments`]: () => ({
    body: [
      { id: "a1", name: "Form of the city.pdf", bytes: 1_480_000, author: BOB.name, created_at: DATE },
      { id: "a2", name: "Notes from the workshop.md", bytes: 5_300, author: null, created_at: DATE },
    ],
  }),
};

/** Answers as the server does; what it has no answer for is not found, or a change that worked. */
export function fakeServer(routes: Routes = {}) {
  const calls: [string, unknown][] = [];
  const answers = { ...ROUTES, ...routes };
  const api = createApi(
    createCall(async (method, path, body) => {
      const key = `${method} ${path}`;
      calls.push([key, body]);
      const known = answers[key];
      if (known) return { status: 200, body: null, ...(await known(body)) };
      if (method === "GET") {
        const isList = /\/(comments|decisions|attachments)$/.test(path);
        return isList ? { status: 200, body: [] } : { status: 404, body: { error: "not_found" } };
      }
      return { status: 200, body: { id: "x1", number: 9 } };
    }),
  );
  return { api, calls };
}

export interface DemoProps extends Partial<Omit<ProjectsContext, "navigate">> {
  /** The address that is open at first. */
  path: string;
  routes?: Routes;
  onNavigate?: (path: string) => void;
  /** Shown instead of the page at `path` until a link leads elsewhere. */
  children?: ReactNode;
}

/** The pages with a made-up server; links between them work. */
export function Demo({ path, routes, onNavigate, children, ...context }: DemoProps) {
  const [address, setAddress] = useState(path);
  const [{ api }] = useState(() => fakeServer(routes));
  return (
    <ProjectsProvider
      value={{
        api,
        me: ADA,
        language: "en",
        openLink: () => {},
        ...context,
        navigate: (path) => {
          setAddress(path);
          onNavigate?.(path);
        },
      }}
    >
      {(address === path && children) || <ProjectPages path={address} />}
    </ProjectsProvider>
  );
}
