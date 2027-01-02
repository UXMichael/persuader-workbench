// What the pages ask a persuader-server for. How a request gets there is up to the application: a browser sends
// the cookie of the session, a desktop app goes through its own process, which holds the token.

import type {
  AgentDefinition,
  Definition,
  OpenRun,
  OpenWorkflow,
  ProjectWorkflows,
  Run,
  RunAnswer,
  RunQuestion,
  ScheduleDraft,
  WorkflowVersion,
} from "./workflows.ts";

export interface Named {
  id: string;
  name: string;
}

/** The signed-in user, as far as the pages need to know them. */
export interface Me extends Named {
  role: "user" | "admin";
}

export type TeamRole = "member" | "lead";

export interface Member {
  /** The id of the user. */
  id: string;
  name: string;
  role: TeamRole;
  /** Whether the account can be used. */
  active: boolean;
}

export interface Team extends Named {
  description: string;
  version: number;
  members: Member[];
  /** Whether the user may change it. */
  manage: boolean;
}

export interface TeamDraft {
  name: string;
  description: string;
}

// PM²

export type UnitKind = "portfolio" | "programme" | "project";
export const CANDIDATE = ["identified", "evaluated", "prioritised", "approved"] as const;
export type Status = (typeof CANDIDATE)[number] | "running" | "suspended" | "ended" | "terminated" | "rejected";
export const PHASES = ["initiating", "planning", "executing", "closing"] as const;
export type Phase = (typeof PHASES)[number];
export type Step =
  | "evaluate"
  | "prioritise"
  | "approve"
  | "start"
  | "advance"
  | "end"
  | "resume"
  | "suspend"
  | "reject"
  | "terminate";
/** All roles, in the groups in which they are shown. */
export const ROLES = {
  organisation: { directing: ["pfdg"], supporting: ["pfso"] },
  portfolio: { directing: ["pfsc"], managing: ["pfm"] },
  programme: { directing: ["pgo", "pgsc"], managing: ["pgbm", "pgm"], supporting: ["pgso"] },
  project: {
    directing: ["po", "sp", "psc"],
    managing: ["bm", "pm", "pma"],
    performing: ["big", "ur", "pct", "cpm"],
    agile: ["teco", "prow", "arow", "atem"],
    supporting: ["pst", "pso", "pqa"],
  },
} as const;
export type RoleGroup = "directing" | "managing" | "performing" | "agile" | "supporting";
type RolesOf<Groups> = Groups extends Record<string, readonly (infer Role)[]> ? Role : never;
export type UnitRole = { [Kind in keyof typeof ROLES]: RolesOf<(typeof ROLES)[Kind]> }[keyof typeof ROLES];

export interface RoleHolder {
  role: UnitRole;
  /** The id of the user. */
  id: string;
  name: string;
  active: boolean;
}

export interface Governance {
  roles: RoleHolder[];
  /** The roles that the user gives and takes. */
  assign: UnitRole[];
}

/** The unit that another one belongs to. */
export interface Parent extends Named {
  kind: UnitKind;
  /** Whether the user may open it. */
  open: boolean;
}

/** A portfolio, programme or project. The id of a project is that of its unit. */
export interface Unit extends Named {
  kind: UnitKind;
  description: string;
  version: number;
  parent_id: string | null;
  parent: Parent | null;
  /** Of a portfolio it says nothing. */
  status: Status;
  phase: Phase;
  priority: number | null;
}

export interface UnitSummary extends Unit {
  /** Work items on the boards of a project. */
  open: number;
  done: number;
}

export interface Overview {
  organisation: Governance;
  create_portfolio: boolean;
  /** Also a programme that is in no portfolio. */
  create_programme: boolean;
  /** The ids of the portfolios in which the user may create a programme. */
  create_programme_in: string[];
  /** The portfolios and programmes in which the user may create a project without leading a team. */
  create_project_in: string[];
  units: UnitSummary[];
}

export interface NextStep {
  step: Step;
  /** The documents that have to be approved first. */
  missing: string[];
}

export type DocumentState = "draft" | "submitted" | "approved" | "waived";

export interface DocumentInfo {
  state: DocumentState;
  version: number;
  /** null when the account was deleted. */
  author: string | null;
  updated_at: string;
  approved_version: number | null;
  approver: string | null;
  approved_at: string | null;
}

export interface Artefact {
  /** The name of the document in PM², see `artefacts.ts`. */
  artefact: string;
  /** null when it accompanies the unit all the time. */
  phase: Phase | null;
  responsible: UnitRole[];
  accountable: UnitRole[];
  /** A log, which is kept up and never approved. */
  log: boolean;
  /** Whether a step waits for it. */
  required: boolean;
  /** null when nobody has started it. */
  document: DocumentInfo | null;
}

export interface UnitDetails extends Unit, Governance {
  manage: boolean;
  can_delete: boolean;
  steps: NextStep[];
  documents: Artefact[];
}

export interface DocumentPage extends Artefact {
  content: string;
  /** The text that was approved last, "" when there is none. */
  approved_content: string;
  can_write: boolean;
  can_approve: boolean;
}

export type DocumentDecision = "submit" | "approve" | "return" | "waive";

export interface Decision {
  id: string;
  user: string | null;
  /** A step, or what was decided about a document. */
  decision: Step | `${DocumentDecision}_document`;
  artefact: string | null;
  /** Where the unit was afterwards. */
  status: Status;
  phase: Phase;
  note: string;
  created_at: string;
}

export interface UnitDraft {
  name: string;
  description: string;
  parent_id: string | null;
}

/** Whom the user can choose for a team or role, which teams for a project, and where projects can go. */
export interface Directory {
  people: (Named & { email: string | null })[];
  teams: Named[];
  units: (Named & { kind: UnitKind })[];
}

// Projects and boards

export interface ProjectTeam extends Named {
  members: Member[];
}

export interface Board extends Named {
  project_id: string;
  team_id: string | null;
  version: number;
  /** Counts all changes, also those of the work items. Servers before version 0.11 do not send it. */
  revision?: number;
}

/** What is to be reached in a project by when. */
export interface Milestone extends Named {
  description: string;
  /** A day as in `2027-03-31`, without a time zone. */
  due: string | null;
  reached_at: string | null;
  version: number;
}

export interface MilestoneDraft {
  name: string;
  description: string;
  due: string | null;
  reached: boolean;
}

export interface Project extends Named {
  description: string;
  version: number;
  updated_at: string;
  teams: ProjectTeam[];
  boards: (Board & { open: number; done: number })[];
  /** In the order in which they are due. Servers before version 0.21 have none. */
  milestones?: (Milestone & { open: number; done: number })[];
  parent: Parent | null;
  status: Status;
  phase: Phase;
  priority: number | null;
  manage: boolean;
  /** Whether the user may change its milestones, workflows and work items. */
  work?: boolean;
  can_delete: boolean;
}

export interface ProjectDraft extends UnitDraft {
  /** The ids. */
  teams: string[];
}

export interface BoardDraft {
  name: string;
  team_id: string | null;
}

/** As on the boards of persuader. */
export const LANES = ["backlog", "ready", "in_progress", "review", "done"] as const;
export type Lane = (typeof LANES)[number];
export const KINDS = ["user_story", "task", "bug", "epic"] as const;
export type Kind = (typeof KINDS)[number];

/** By MoSCoW, the most important first. */
export const PRIORITIES = ["must", "should", "could", "wont"] as const;
export type Priority = (typeof PRIORITIES)[number];

export interface ItemDraft {
  kind: Kind;
  title: string;
  description: string;
  assignee_id: string | null;
  /** Servers before version 0.21 do not send it. */
  milestone_id?: string | null;
  /** A program that works on it instead of a person, see `OpenBoard.agents`. */
  agent?: string | null;
  /** Servers before version 0.23 do not send it. */
  priority?: Priority | null;
  /** What it waits for, and what waits for it. Without them the links stay. See `OpenBoard.candidates`. */
  predecessors?: ItemRef[];
  successors?: ItemRef[];
}

/** Where a work item is. */
export interface ItemRef {
  board_id: string;
  number: number;
}

/** A work item in short, on any board of the project. */
export interface LinkedItem extends ItemRef {
  /** The name of the board. */
  board: string;
  title: string;
  lane: Lane;
}

export interface WorkItem extends ItemDraft {
  predecessors?: LinkedItem[];
  successors?: LinkedItem[];
  number: number;
  lane: Lane;
  assignee: string | null;
  /** null when the account was deleted. */
  author: string | null;
  comments: number;
  /** How many files it has. */
  attachments?: number;
  version: number;
  created_at: string;
  updated_at: string;
}

export interface OpenBoard extends Board {
  project: Named;
  teams: ProjectTeam[];
  /** Those with a role in the project, who can get work, too. */
  roles: RoleHolder[];
  /** In their order, all lanes together. */
  items: WorkItem[];
  /**
   * Programs that items can go to, such as "Claude". Servers before version 0.23 do not send it; they know no
   * priorities and attachments either.
   */
  agents?: string[];
  /** Those of the project. */
  milestones?: Milestone[];
  /**
   * The work items of the project that nobody has begun, which others can be linked to. Servers before version 0.37 do
   * not send it; there items have no links and stay on their board.
   */
  candidates?: LinkedItem[];
  manage: boolean;
  /** Whether the user may change the work items. */
  work: boolean;
}

export interface Attachment {
  id: string;
  name: string;
  bytes: number;
  /** null when the account was deleted. */
  author: string | null;
  created_at: string;
}
/** What the server takes. */
export const MAX_ATTACHMENT = 10 * 1024 * 1024;

export interface ItemComment {
  id: string;
  author_id: string | null;
  author: string | null;
  text: string;
  created_at: string;
}

// Requests

export interface AgentDraft {
  name: string;
  description: string;
  definition: AgentDefinition;
}

export interface WorkflowDraft {
  name: string;
  description: string;
  definition: Definition;
}

export interface Issue {
  path: string;
  message: string;
}

/** The server refused a request; `code` is the name it gives the reason. */
export class ApiFailure extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly issues: Issue[] = [],
  ) {
    super(message);
  }
}

export interface Answer {
  status: number;
  /** null when there is none. */
  body: unknown;
}

/** Brings a request to the server and fails only when it cannot be reached. */
export type Send = (method: string, path: string, body?: unknown) => Promise<Answer>;
export type Call = <T>(method: string, path: string, body?: unknown) => Promise<T>;

/** Requests that fail with an `ApiFailure`. */
export function createCall(send: Send): Call {
  return async <T>(method: string, path: string, body?: unknown) => {
    let answer: Answer;
    try {
      answer = await send(method, path, body);
    } catch (error) {
      throw new ApiFailure("unreachable", String(error));
    }
    if (answer.status >= 200 && answer.status < 300) return answer.body as T;
    const failure = (answer.body ?? {}) as { error?: string; message?: string; issues?: Issue[] };
    throw new ApiFailure(failure.error ?? "internal", failure.message ?? `HTTP ${answer.status}`, failure.issues);
  };
}

const v1 = "/api/v1";
/** The organisation, in which the roles above all portfolios are given. */
export const ORGANISATION = "00000000-0000-0000-0000-000000000000";

/** Everything the pages ask for. */
export function createApi(call: Call) {
  const item = (board: string, number: number) => `${v1}/boards/${board}/items/${number}`;
  const document = (unit: string, artefact: string) => `${v1}/units/${unit}/documents/${artefact}`;
  return {
    getDirectory: () => call<Directory>("GET", `${v1}/directory`),

    listTeams: () => call<Team[]>("GET", `${v1}/teams`),
    createTeam: (draft: TeamDraft) => call<{ id: string }>("POST", `${v1}/teams`, draft),
    /** Changes fail with `outdated` when the entry is not at `version` any more. */
    updateTeam: (id: string, version: number, draft: TeamDraft) =>
      call<null>("PUT", `${v1}/teams/${id}`, { ...draft, version }),
    deleteTeam: (id: string) => call<null>("DELETE", `${v1}/teams/${id}`),
    /** Adds a member or changes the role. */
    setMember: (team: string, user: string, role: TeamRole) =>
      call<null>("PUT", `${v1}/teams/${team}/members/${user}`, { role }),
    removeMember: (team: string, user: string) => call<null>("DELETE", `${v1}/teams/${team}/members/${user}`),

    getOverview: () => call<Overview>("GET", `${v1}/units`),
    getUnit: (id: string) => call<UnitDetails>("GET", `${v1}/units/${id}`),
    createUnit: (kind: "portfolio" | "programme", draft: UnitDraft) =>
      call<{ id: string }>("POST", `${v1}/units`, { ...draft, kind }),
    updateUnit: (id: string, version: number, draft: UnitDraft) =>
      call<null>("PUT", `${v1}/units/${id}`, { ...draft, version }),
    deleteUnit: (id: string) => call<null>("DELETE", `${v1}/units/${id}`),
    setRole: (unit: string, role: UnitRole, user: string) =>
      call<null>("PUT", `${v1}/units/${unit}/roles/${role}/${user}`),
    removeRole: (unit: string, role: UnitRole, user: string) =>
      call<null>("DELETE", `${v1}/units/${unit}/roles/${role}/${user}`),
    /** Fails with `outdated` when the unit is not where the user has seen it. */
    takeStep: (unit: Pick<Unit, "id" | "status" | "phase">, step: Step, note: string, priority: number | null) =>
      call<null>("POST", `${v1}/units/${unit.id}/steps`, {
        step,
        status: unit.status,
        phase: unit.phase,
        note,
        priority,
      }),
    listDecisions: (unit: string) => call<Decision[]>("GET", `${v1}/units/${unit}/decisions`),
    getDocument: (unit: string, artefact: string) => call<DocumentPage>("GET", document(unit, artefact)),
    /** `version` is 0 for a new document. */
    writeDocument: (unit: string, artefact: string, version: number, content: string) =>
      call<null>("PUT", document(unit, artefact), { content, version }),
    decideDocument: (unit: string, artefact: string, version: number, decision: DocumentDecision, note: string) =>
      call<null>("POST", `${document(unit, artefact)}/decision`, { decision, version, note }),

    listProjects: () => call<Project[]>("GET", `${v1}/projects`),
    getProject: (id: string) => call<Project>("GET", `${v1}/projects/${id}`),
    createProject: (draft: ProjectDraft) => call<{ id: string }>("POST", `${v1}/projects`, draft),
    updateProject: (id: string, version: number, draft: ProjectDraft) =>
      call<null>("PUT", `${v1}/projects/${id}`, { ...draft, version }),
    deleteProject: (id: string) => call<null>("DELETE", `${v1}/projects/${id}`),

    createMilestone: (project: string, draft: MilestoneDraft) =>
      call<{ id: string }>("POST", `${v1}/projects/${project}/milestones`, draft),
    updateMilestone: (id: string, version: number, draft: MilestoneDraft) =>
      call<null>("PUT", `${v1}/milestones/${id}`, { ...draft, version }),
    deleteMilestone: (id: string) => call<null>("DELETE", `${v1}/milestones/${id}`),

    getBoard: (id: string) => call<OpenBoard>("GET", `${v1}/boards/${id}`),
    createBoard: (project: string, draft: BoardDraft) =>
      call<{ id: string }>("POST", `${v1}/projects/${project}/boards`, draft),
    updateBoard: (id: string, version: number, draft: BoardDraft) =>
      call<null>("PUT", `${v1}/boards/${id}`, { ...draft, version }),
    deleteBoard: (id: string) => call<null>("DELETE", `${v1}/boards/${id}`),

    createItem: (board: string, lane: Lane, draft: ItemDraft) =>
      call<{ number: number }>("POST", `${v1}/boards/${board}/items`, { ...draft, lane }),
    updateItem: (board: string, number: number, version: number, draft: ItemDraft) =>
      call<null>("PUT", item(board, number), { ...draft, version }),
    /** In front of the item `before`, or to the end of the lane. */
    moveItem: (board: string, number: number, lane: Lane, before: number | null) =>
      call<null>("POST", `${item(board, number)}/move`, { lane, before }),
    /** To another board, where it gets another number. */
    transferItem: (board: string, number: number, to: string) =>
      call<{ number: number }>("POST", `${item(board, number)}/transfer`, { board_id: to }),
    deleteItem: (board: string, number: number) => call<null>("DELETE", item(board, number)),
    listComments: (board: string, number: number) =>
      call<ItemComment[]>("GET", `${item(board, number)}/comments`),
    addComment: (board: string, number: number, text: string) =>
      call<null>("POST", `${item(board, number)}/comments`, { text }),
    listAttachments: (board: string, number: number) =>
      call<Attachment[]>("GET", `${item(board, number)}/attachments`),
    /** `content` is Base64, here and below. */
    addAttachment: (board: string, number: number, name: string, content: string) =>
      call<{ id: string }>("POST", `${item(board, number)}/attachments`, { name, content }),
    getAttachment: (board: string, number: number, id: string) =>
      call<{ name: string; content: string }>("GET", `${item(board, number)}/attachments/${id}`),
    deleteAttachment: (board: string, number: number, id: string) =>
      call<null>("DELETE", `${item(board, number)}/attachments/${id}`),

    getWorkflows: (project: string) => call<ProjectWorkflows>("GET", `${v1}/projects/${project}/workflows`),
    createAgent: (project: string, draft: AgentDraft) =>
      call<{ id: string }>("POST", `${v1}/projects/${project}/agents`, draft),
    updateAgent: (project: string, id: string, version: number, draft: AgentDraft) =>
      call<null>("PUT", `${v1}/projects/${project}/agents/${id}`, { ...draft, version }),
    deleteAgent: (project: string, id: string) => call<null>("DELETE", `${v1}/projects/${project}/agents/${id}`),
    getWorkflow: (id: string) => call<OpenWorkflow>("GET", `${v1}/workflows/${id}`),
    createWorkflow: (project: string, draft: WorkflowDraft) =>
      call<{ id: string }>("POST", `${v1}/projects/${project}/workflows`, draft),
    /** Every change is a new version. */
    updateWorkflow: (id: string, version: number, draft: WorkflowDraft) =>
      call<null>("PUT", `${v1}/workflows/${id}`, { ...draft, version }),
    deleteWorkflow: (id: string) => call<null>("DELETE", `${v1}/workflows/${id}`),
    listVersions: (workflow: string) => call<WorkflowVersion[]>("GET", `${v1}/workflows/${workflow}/versions`),
    getVersion: (workflow: string, version: number) =>
      call<Definition>("GET", `${v1}/workflows/${workflow}/versions/${version}`),
    listRuns: (workflow: string) => call<Run[]>("GET", `${v1}/workflows/${workflow}/runs`),
    getRun: (id: string) => call<OpenRun>("GET", `${v1}/runs/${id}`),
    deleteRun: (id: string) => call<null>("DELETE", `${v1}/runs/${id}`),

    // On a runner; servers before version 0.25 have none.
    /** `version` is the one that the user has seen. `computer`: one of their own computers in place of a runner. */
    startRun: (workflow: string, version: number, task: string, computer?: string) =>
      call<{ id: string }>("POST", `${v1}/workflows/${workflow}/runs`, { version, task, computer }),
    controlRun: (id: string, action: "pause" | "resume" | "cancel") =>
      call<null>("POST", `${v1}/runs/${id}/${action}`),
    createSchedule: (workflow: string, draft: ScheduleDraft) =>
      call<{ id: string }>("POST", `${v1}/workflows/${workflow}/schedules`, draft),
    updateSchedule: (id: string, draft: ScheduleDraft) => call<null>("PUT", `${v1}/schedules/${id}`, draft),
    controlSchedule: (id: string, action: "pause" | "resume") => call<null>("POST", `${v1}/schedules/${id}/${action}`),
    /** The runs that it has started stay. */
    deleteSchedule: (id: string) => call<null>("DELETE", `${v1}/schedules/${id}`),
    /** What waits for an answer of the user, in all projects. */
    listQuestions: () => call<RunQuestion[]>("GET", `${v1}/questions`),
    answerQuestion: (id: string, answer: RunAnswer) => call<null>("POST", `${v1}/questions/${id}/answer`, answer),
  };
}
export type Api = ReturnType<typeof createApi>;
