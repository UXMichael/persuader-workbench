// The commands of src-tauri/src and the native dialogs. What concerns a running
// agent names the task it belongs to first.
import { Channel, invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { ask, open } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";
import type { Theme } from "@uxmichael/glut";
import type { AgentServer, Connect, FormAnswer, FormRequest, LocalRun, ProjectWorkflows, Trial, TrialReply, WorkflowProposal } from "@uxmichael/persuader-projects";
import type { Change as ConfigChange, Json, JsonObject } from "./config";
import { t, type LanguageChoice } from "./i18n";

export type LayerId = "user" | "repository" | "project";

export interface Layer {
  id: LayerId;
  path: string;
  exists: boolean;
  values: JsonObject;
  error: string | null;
}

export interface Snapshot {
  layers: Layer[];
  /** The Git root the open project belongs to. */
  repository: string | null;
  environment: string[];
}

export const loadConfig = (project: string | null) =>
  invoke<Snapshot>("load_config", { project });

export const saveConfig = (project: string | null, layer: LayerId, changes: ConfigChange[]) =>
  invoke<Snapshot>("save_config", { project, layer, changes });

/** A provider that persuader knows, chosen with the model prefix `<name>/`. */
export interface Provider {
  name: string;
  label: string;
  /** It has no address that fits everybody, so a profile has to name one. */
  needsAddress: boolean;
}

export const listProviders = () => invoke<Provider[]>("list_providers");

/** The app's own settings, `gui.json`; see src-tauri/src/settings.rs. */
/** A project on a persuader-server. */
export interface ServerProject {
  /** The address of the server. */
  server: string;
  /** Its id there. */
  project: string;
  /** As it was when it was assigned, for when the server cannot be asked. */
  name: string;
}

/** A board of the project that a workspace belongs to. */
export interface ServerBoard {
  /** Its id on the server. */
  board: string;
  /** As it was when it was assigned. */
  name: string;
}

export interface Settings {
  theme: Theme;
  language: LanguageChoice;
  /** The one in front. */
  project: string | null;
  openProjects: string[];
  /** All known ones, the one opened last first. */
  projects: string[];
  /** By the path of a workspace: the project on a server that it belongs to. */
  workspaceProjects: Record<string, ServerProject>;
  /** By the path of a workspace: the boards of its project that it is for. */
  workspaceBoards: Record<string, ServerBoard[]>;
  /** By the path of a workspace: the folders its agents work in besides its own. */
  workspaceFolders: Record<string, string[]>;
  setupSkipped: string[];
  sidePanelCollapsed: boolean;
  taskListCollapsed: boolean;
  favoriteModels: string[];
  hiddenModels: string[];
  /** The address of the persuader-server whose pages are shown. */
  server: string | null;
  /** Ends the app with its window, in place of waiting in the background for workflows from somewhere else. */
  quitOnClose: boolean;
  /** By which the servers know this computer; missing until it has asked one for work. */
  computer?: string | null;
}

export interface LoadedSettings {
  path: string;
  settings: Settings;
  error: string | null;
}

export type SettingsChange =
  | { kind: "theme"; theme: Theme }
  | { kind: "language"; language: LanguageChoice }
  | { kind: "openProject"; path: string }
  | { kind: "closeProject"; path: string }
  | { kind: "forgetProject"; path: string }
  | { kind: "assignProject"; path: string; project: ServerProject | null }
  /** A workspace on a board belongs to the project of the board, too. */
  | { kind: "assignBoard"; path: string; project: ServerProject; board: ServerBoard; on: boolean }
  | { kind: "workspaceFolder"; path: string; folder: string; on: boolean }
  | { kind: "skipSetup"; path: string; on: boolean }
  | { kind: "quitOnClose"; on: boolean }
  | { kind: "collapseSidePanel"; on: boolean }
  | { kind: "collapseTaskList"; on: boolean }
  | { kind: "favoriteModel" | "hideModel"; model: string; on: boolean }
  | { kind: "server"; url: string | null }
  /** Also drops the assignments of workspaces to its projects. */
  | { kind: "removeServer"; url: string };

export const loadSettings = () => invoke<LoadedSettings>("load_settings");

export const changeSettings = (change: SettingsChange) =>
  invoke<Settings>("change_settings", { change });

/** Where models come from; its id is the prefix of their ids. */
export interface ModelSource {
  id: string;
  kind: "config" | "claudeCli" | "profile";
  name: string;
  provider: string;
  baseUrl: string | null;
  apiKeyEnv: string | null;
  /** The variable `apiKeyEnv` is not set for the app. */
  keyMissing: boolean;
}

export interface Library {
  path: string;
  sources: ModelSource[];
  error: string | null;
}

/** An entry of `models.json`, prices in USD per million tokens. */
export interface ModelValues {
  context_window?: number;
  max_output_tokens?: number;
  input_price?: number;
  output_price?: number;
}

export interface LibraryModel {
  id: string;
  /** The provider's own name of the model. */
  name: string;
  /** What the user entered. */
  own: ModelValues | null;
  /** That, completed with what is known. */
  values: ModelValues;
}

/** `problem`: why the provider's list is missing. */
export interface SourceModels {
  models: LibraryModel[];
  problem: string | null;
}

export interface Profile {
  name?: string;
  provider: string;
  base_url?: string;
  api_key_env?: string;
}

/** Why something was not saved; `field` is the key of the wrong value. */
export interface Refused {
  field: string | null;
  message: string;
}

export const loadLibrary = () => invoke<Library>("load_library");

export const libraryModels = (source: string) =>
  invoke<SourceModels>("library_models", { source });

/** Rejects with `Refused`, like `saveModel`. */
export const saveProfile = (id: string, profile: Profile, create: boolean) =>
  invoke<Library>("save_profile", { id, profile, create });

export const deleteProfile = (id: string) => invoke<Library>("delete_profile", { id });

export const saveModel = (id: string, model: ModelValues) =>
  invoke<void>("save_model", { id, model });

export const deleteModel = (id: string) => invoke<void>("delete_model", { id });

export interface AgentError {
  message: string;
  /** The last lines of the agent's stderr. */
  log: string[];
}

export interface Mode {
  id: string;
  name: string;
  description?: string;
}

export interface AgentInfo {
  version: string;
  modes: { currentModeId: string; availableModes: Mode[] };
  /** Null if this version cannot change it. */
  model: string | null;
  /** What can be chosen for the chat; the agent profiles only if the config has some. */
  options: ConfigOption[];
  /** Whether this version can manage the files in the chat. */
  files: boolean;
  /** Whether this version can take back its edits. */
  undo: boolean;
  /** Whether this version can manage memory notes and documents. */
  memory: boolean;
  docs: boolean;
  /** Whether this version shows the team. */
  team: boolean;
  /** Whether this version stores its sessions. */
  sessions: boolean;
  sessionId: string;
}

/** An ACP session config option, such as the agent profile. */
export interface ConfigOption {
  id: string;
  currentValue: Json;
  options?: { value: string; name: string; description?: string }[];
}

export interface ChatFile {
  /** Relative to the project, absolute outside of it. */
  path: string;
  readOnly: boolean;
  /** Estimated size; null when the file is missing or no text. */
  tokens: number | null;
}

/** Edits the agent wrote together. */
export interface Change {
  id: number;
  files: string[];
  /** One for each Git repository with changed files. */
  commits: { id: string; message: string }[];
}

/** What requests to models used, including commit messages and team members. */
export interface Usage {
  requests: number;
  promptTokens: number;
  completionTokens: number;
  /** The part of `promptTokens` the provider had in its cache. */
  cachedTokens: number;
  /** USD; null if no price is known. */
  cost: number | null;
  /** Requests that are missing in `cost`. */
  unpriced: number;
  /** Requests whose tokens the server did not report. */
  estimated: number;
}

/** How full the context window is. */
export interface ContextFill {
  used: number;
  size: number;
  /** The server has not reported any tokens yet. */
  usedEstimated?: boolean;
  /** Nobody knows the size, so that nothing can be said about how full it is. */
  sizeGuessed?: boolean;
}

/** The ACP `session/update` kinds the app shows; others are ignored. */
export type SessionUpdate =
  | {
      /** The user's own messages arrive only from a stored session. */
      sessionUpdate: "user_message_chunk" | "agent_message_chunk" | "agent_thought_chunk";
      content: { type: string; text?: string };
    }
  | { sessionUpdate: "available_commands_update"; availableCommands: Command[] }
  /** Tokens in the context window. */
  | {
      sessionUpdate: "usage_update";
      used: number;
      size: number;
      /** What is not certain; missing from agents before 0.20. */
      _meta?: { persuader?: { usedEstimated?: boolean; sizeGuessed?: boolean } };
    }
  | {
      sessionUpdate: "session_info_update";
      _meta?: { persuader?: { usage?: { answer: Usage; session: Usage } } };
    }
  /** The steps of the task, all of them every time. */
  | { sessionUpdate: "plan"; entries: Todo[] }
  | { sessionUpdate: "current_mode_update"; currentModeId: string }
  | { sessionUpdate: "config_option_update"; configOptions: ConfigOption[] }
  | ({ sessionUpdate: "tool_call"; title: string; _meta?: { persuader?: { agent?: string } } } & ToolCall)
  | ({ sessionUpdate: "tool_call_update"; title?: string } & ToolCall);

/** A step of a longer task. */
export interface Todo {
  content: string;
  status: "pending" | "in_progress" | "completed";
}

/** A slash command; it is sent as a message `/name arguments`. */
export interface Command {
  name: string;
  description: string;
  /** Missing if the command takes no arguments. */
  input?: { hint: string } | null;
}

interface ToolCall {
  toolCallId: string;
  status?: string;
  rawInput?: Json;
  content?: ToolContent[];
}

export type ToolContent =
  | { type: "content"; content: { type: string; text?: string } }
  | FileDiff
  | { type: "terminal" };

/** The whole file before (null: it is new) and after an edit. */
export interface FileDiff {
  type: "diff";
  path: string;
  oldText?: string | null;
  newText: string;
}

/** A part of the config section `approvals`. */
export interface ApprovalRules {
  tools?: Record<string, string>;
  allow_commands?: string[];
}

/** A tool call the agent runs only if the user allows it. */
export interface Permission {
  id: number;
  title: string;
  input: Json;
  /** The kind of the call: `edit`, `execute`, `fetch`, ... */
  kind?: string | null;
  /** The change an edit would make. */
  content?: ToolContent[] | null;
  /** The `approvals` section that would answer this question. */
  rule?: ApprovalRules | null;
  /** The team member or subagent that asks. */
  agent?: string | null;
  options: { optionId: string; name: string; kind: string }[];
}

/** What an agent asks in a form, for information only; it never allows anything. */
export interface FormOfAgent extends FormRequest {
  id: number;
}
/** What waits for the user. */
export type AgentQuestion = Permission | FormOfAgent;

export type AgentEvent =
  | { type: "update"; update: SessionUpdate }
  | ({ type: "permission" } & Permission)
  | ({ type: "form" } & FormOfAgent)
  | { type: "turnEnded"; stopReason: string | null; error: string | null }
  | ({ type: "exited" } & AgentError);

/**
 * Resolves when the agent is ready, rejects with an `AgentError`. With the id
 * of a stored session its conversation arrives as events. `project` is the folder it
 * works in: that of the `workspace`, whose other folders it gets as well, or a worktree.
 */
export const startAgent = (
  task: string,
  project: string,
  workspace: string,
  session: string | null,
  onEvent: (event: AgentEvent) => void,
  /** The Kanban board whose team the agent leads. */
  board: string | null,
) => invoke<AgentInfo>("start_agent", { task, project, workspace, session, board, onEvent: new Channel(onEvent) });

/** A stored session. */
export interface SessionInfo {
  sessionId: string;
  title?: string | null;
  /** ISO 8601 */
  updatedAt?: string | null;
}

/** The latest first. */
export const listSessions = (task: string, project: string) =>
  invoke<SessionInfo[]>("list_sessions", { task, project });

export const deleteSession = (task: string, session: string) =>
  invoke<void>("delete_session", { task, session });

export const stopAgent = (task: string) => invoke<void>("stop_agent", { task });

/** Stops the agents and closes the terminals of all tasks. */
export const stopAgents = () => invoke<void>("stop_agents");

/** Resolves when the prompt is sent; the answer arrives as events. */
export const sendPrompt = (task: string, text: string) =>
  invoke<void>("send_prompt", { task, text });

/** The user's comment on a line of a change. */
export interface ReviewComment {
  path: string;
  /** The number of the line in the new file, for a removed one in the old. */
  line: number;
  removed: boolean;
  /** The text of the line. */
  code: string;
  text: string;
}

/** The comments and `text` as one message for the agent that works in `folder`. */
export const reviewMessage = (folder: string, comments: ReviewComment[], text: string) =>
  invoke<string>("review_message", { folder, comments, text });

export const cancelPrompt = (task: string) => invoke<void>("cancel_prompt", { task });

export const setMode = (task: string, mode: string) => invoke<void>("set_mode", { task, mode });

/** Changes the model of the open chat and returns the one then in use. */
export const setModel = (task: string, model: string) =>
  invoke<string>("set_model", { task, model });

/** Chooses the agent profile of the open chat, which can bring another mode and model. */
export const setProfile = (task: string, profile: string) =>
  invoke<ConfigOption[]>("set_profile", { task, profile });

// The next six work only between two answers of the agent. The first three
// return the files then in the chat.
export const chatFiles = (task: string) => invoke<ChatFile[]>("chat_files", { task });

/** Adds files, or changes whether the model may edit them. */
export const addFiles = (task: string, paths: string[], readOnly: boolean) =>
  invoke<ChatFile[]>("add_files", { task, paths, readOnly });

export const dropFiles = (task: string, paths: string[]) =>
  invoke<ChatFile[]>("drop_files", { task, paths });

/** The latest change of the session that can be undone. */
export const lastChange = (task: string) => invoke<Change | null>("last_change", { task });

/** Restores the files and removes the commit; returns the change before. */
export const undoChange = (task: string, id: number) =>
  invoke<Change | null>("undo_change", { task, id });

export const projectFiles = (task: string) => invoke<string[]>("project_files", { task });

/** `user`: for all projects. */
export type Scope = "project" | "user";

export interface Note {
  scope: Scope;
  name: string;
  description: string;
  path: string;
}

export interface NoteText {
  description: string;
  text: string;
}

// The notes are files of the workspace and of the user, so no agent has to run; see src-tauri/src/notes.rs.
// `project` is the folder in which the agents work.

/** `enabled`: whether the agents use them (`memory` in the config). */
export const listNotes = (project: string) => invoke<{ notes: Note[]; enabled: boolean }>("list_notes", { project });

/** The best match first. */
export const searchNotes = (project: string, query: string) => invoke<Note[]>("search_notes", { project, query });

export const readNote = (project: string, { scope, name }: Note) =>
  invoke<NoteText>("read_note", { project, scope, name });

/** Changes the note `name`, or writes a new one when it is null. */
export const writeNote = (project: string, scope: Scope, name: string | null, text: NoteText) =>
  invoke<string>("write_note", { project, scope, name, ...text });

export const deleteNote = (project: string, { scope, name }: Note) =>
  invoke<void>("delete_note", { project, scope, name });

/** Deletes all notes of `scope`. Fails if there are others than `names`, which the user has not seen. */
export const clearNotes = (project: string, scope: Scope, names: string[]) =>
  invoke<void>("clear_notes", { project, scope, names });

export interface McpServer {
  name: string;
  /** Whether it belongs to the agent; otherwise all agents share it. */
  own: boolean;
  connected: boolean;
  tools: { name: string; description: string | null }[];
}

/** An agent of the team, see `overview` in crates/persuader-adk/src/team.rs of persuader-server. */
export interface TeamAgent {
  name: string;
  /** Its name among the agents of all teams. */
  id: string;
  lead: boolean;
  /** Null for the lead. */
  description: string | null;
  prompt: string;
  model: string;
  mode: string;
  mcpServers: McpServer[];
  sharedMcpServers: boolean;
  sharedDocs: boolean;
  /** The knowledge areas in which it finds documents; null or missing for all. */
  knowledge?: string[] | null;
}

export interface Team {
  /** `default` for the one in `team` of the config, else its name in `teams`. */
  name: string;
  /** Whether it works in this chat. */
  enabled: boolean;
  /** Whether the agents are set up and their servers started. */
  running: boolean;
  /** The lead first. */
  agents: TeamAgent[];
}

/**
 * The team `name`, or the one of the chat, and the names of all teams. `team` is null when
 * the config has none for the chat.
 */
export const getTeam = (task: string, name: string | null) =>
  invoke<{ team: Team | null; teams: string[] }>("get_team", { task, name });

/** Answers a permission request; without an option it is rejected. */
export const answerPermission = (task: string, id: number, option: string | null) =>
  invoke<void>("answer_permission", { task, id, option });
/** Answers a form, without values when the user does not want to. */
export const fillForm = (task: string, id: number, values: FormAnswer) => invoke<void>("fill_form", { task, id, values });

/** A Git worktree made for one task; see src-tauri/src/worktrees.rs. */
export interface Worktree {
  path: string;
  /** The folder in it that matches the project. */
  folder: string;
  title: string;
  /** What the agent is to do; null when the task only has a title. */
  description: string | null;
  /** Null when no branch is checked out. */
  branch: string | null;
}

/** What a worktree holds that the project does not have. */
export interface WorktreeState {
  branch: string | null;
  /** The branch of the project folder. */
  target: string | null;
  /** Commits the project folder's branch does not have. */
  commits: number;
  /** Commits of no branch: removing the worktree loses them. */
  looseCommits: number;
  /** The first files with changes that are not committed, and how many there are. */
  files: string[];
  fileCount: number;
  ignored: string[];
  ignoredCount: number;
  token: string;
}

/** `problem`: why the project can have none. */
export const listWorktrees = (project: string) =>
  invoke<{ problem: string | null; worktrees: Worktree[] }>("list_worktrees", { project });

/** Without a title the description gives one. */
export const createWorktree = (project: string, title: string, description: string) =>
  invoke<Worktree>("create_worktree", { project, title, description });

export const worktreeState = (project: string, path: string) =>
  invoke<WorktreeState>("worktree_state", { project, path });

/**
 * Deletes the worktree unless it has changed since the state with this token.
 * Returns the branch if it stays, because its commits are not merged.
 */
export const removeWorktree = (project: string, path: string, token: string) =>
  invoke<string | null>("remove_worktree", { project, path, token });

/** Merges into the branch of the project folder; returns how many commits. */
export const mergeWorktree = (project: string, path: string) =>
  invoke<number>("merge_worktree", { project, path });

/** The state of a work item, in the order of the lanes; see core/crates/persuader-boards. */
export const LANES = ["backlog", "ready", "in_progress", "review", "done"] as const;
export type Lane = (typeof LANES)[number];

export const ITEM_KINDS = ["epic", "user_story", "bug", "task"] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];

export type Author = { kind: "user" } | { kind: "system" } | { kind: "agent"; name: string };

export interface ItemComment {
  author: Author;
  /** Markdown, untrusted. */
  text: string;
  /** Seconds since 1970. */
  time: number;
}

export interface WorkItem {
  id: number;
  kind: ItemKind;
  title: string;
  description: string;
  lane: Lane;
  /** The item the team made it out of. */
  parent: number | null;
  author: Author;
  /** The team cannot go on without the user. */
  blocked: boolean;
  comments: ItemComment[];
}

export interface Board {
  id: string;
  name: string;
  /** `default` for the one in `team` of the config, else its name in `teams`. */
  team: string | null;
  /** Whether the team starts by itself when there is something to do. */
  active: boolean;
  /** Why it stopped, unless the user stopped it. */
  problem: string | null;
  /** Whether the team works in a worktree of its own. */
  separate: boolean;
  /** The `path` of that worktree, once there is one. */
  worktree: string | null;
  /** Goes up with every change. */
  revision: number;
  /** In the order they are shown in and worked off. */
  items: WorkItem[];
  hasWork: boolean;
  /** Items in progress that wait for their parts. */
  waiting: number[];
}

export interface Draft {
  kind: ItemKind;
  title: string;
  description: string;
}

export type BoardChange =
  | { kind: "rename"; name: string }
  | { kind: "assign"; team: string | null }
  | { kind: "activate"; on: boolean; problem?: string }
  | { kind: "add"; draft: Draft; lane: Lane }
  | { kind: "edit"; item: number; draft: Draft }
  /** In front of `before`, or to the end of the lane. */
  | { kind: "move"; item: number; lane: Lane; before: number | null }
  | { kind: "comment"; item: number; text: string }
  | { kind: "delete"; item: number };

/** `problems`: boards that cannot be read and why. */
export const listBoards = (project: string) =>
  invoke<{ boards: Board[]; problems: string[] }>("list_boards", { project });

export const createBoard = (project: string, name: string, team: string | null, separate: boolean) =>
  invoke<Board>("create_board", { project, name, team, separate });

export const changeBoard = (project: string, board: string, change: BoardChange) =>
  invoke<Board>("change_board", { project, board, change });

/** Gives the board to the project `target`; its team waits to be started there. */
export const moveBoard = (project: string, board: string, target: string, team: string | null, separate: boolean) =>
  invoke<Board>("move_board", { project, board, target, team, separate });

/** Its worktree stays. */
export const deleteBoard = (project: string, board: string) =>
  invoke<void>("delete_board", { project, board });

/** Where the team works; creates the worktree if there is none. Null for the project folder. */
export const boardWorktree = (project: string, board: string) =>
  invoke<Worktree | null>("board_worktree", { project, board });

export interface TerminalSize {
  rows: number;
  cols: number;
}

export type TerminalEvent =
  /** `bytes` is to be acknowledged once the text is drawn. */
  { type: "output"; text: string; bytes: number } | { type: "exited"; code: number };

/** The backend works on commands at the same time; opening and closing a task's terminal needs an order. */
const terminalOrder = new Map<string, Promise<unknown>>();

function inOrder<T>(task: string, work: () => Promise<T>): Promise<T> {
  const result = (terminalOrder.get(task) ?? Promise.resolve()).then(work);
  const settled = result
    .catch(() => {})
    .then(() => {
      if (terminalOrder.get(task) === settled) terminalOrder.delete(task);
    });
  terminalOrder.set(task, settled);
  return result;
}

/** Opens a shell in place of the task's terminal; returns its id. */
export const openTerminal = (
  task: string,
  folder: string,
  size: TerminalSize,
  onEvent: (event: TerminalEvent) => void,
) =>
  inOrder(task, () =>
    invoke<number>("open_terminal", { task, folder, size, onEvent: new Channel(onEvent) }),
  );

export const writeTerminal = (task: string, id: number, text: string) =>
  invoke<void>("write_terminal", { task, id, text });

export const resizeTerminal = (task: string, id: number, size: TerminalSize) =>
  invoke<void>("resize_terminal", { task, id, size });

export const acknowledgeTerminal = (task: string, id: number, bytes: number) =>
  invoke<void>("acknowledge_terminal", { task, id, bytes });

export const closeTerminal = (task: string) =>
  inOrder(task, () => invoke<void>("close_terminal", { task }));

/** Days, or months for a year, up to today. */
export type UsagePeriod = "week" | "month" | "year";

export interface UsageShare {
  name: string;
  usage: Usage;
}

export interface UsageOverview {
  total: Usage;
  /** The oldest first, without gaps; `start` is the first day, `YYYY-MM-DD`. */
  slots: { start: string; usage: Usage }[];
  /** The most expensive first. */
  models: UsageShare[];
  /** Also those that `project` leaves out. */
  projects: UsageShare[];
  /** Lines of the log that could not be read. */
  damaged: number;
}

/** The usage of app and terminal, of all projects without `project`. */
export const usageOverview = (period: UsagePeriod, project: string | null) =>
  invoke<UsageOverview>("usage_overview", { period, project });

// Workflows of agents, see src-tauri/src/workflows.rs

/** A run on this computer. */
export interface WorkflowRun extends LocalRun {
  /** The address of the server that has the workflow. */
  server: string;
  /** Of the workflow. */
  name: string;
}

/** What an agent does at a step at the moment. */
export interface RunActivity {
  /** The end of what it writes. */
  text: string;
  tool: string | null;
  /** The last ones it has called, `tool` among them. */
  tools: string[];
  /** Its questions, also forms. */
  permissions: AgentQuestion[];
  /** What the user has written to it, the oldest first. */
  notes: { text: string; read: boolean }[];
}

export type RunNews =
  | { type: "run"; run: WorkflowRun }
  | { type: "activity"; run: string; step: string; round: number; activity: RunActivity | null };

/** What the user has to know before a workflow starts. */
export interface PreparedRun {
  version: number;
  /** Why it cannot run. */
  problem: string | null;
  servers: {
    /** The name of an agent that uses it. */
    agent: string;
    server: AgentServer;
    /** Before, with exactly this definition. */
    allowed: boolean;
    /** Environment variables that are not set. */
    missing: string[];
  }[];
  models: string[];
  /** The names of the agents that may create and change boards, work items and milestones. */
  changes_project: string[];
}

export interface RunStart {
  server: string;
  workflow: string;
  /** The one that the user has seen. */
  version: number;
  workspace: string;
  task: string;
  ownWorktree: boolean;
  /** Models that the user does not have; the usual one answers instead. */
  replaced: string[];
  /** MCP servers that the user has allowed now. */
  allowed: AgentServer[];
}

/** Tells all runs of this computer now and what happens from now on. The last caller is the only one who hears it. */
export const watchRuns = (onNews: (news: RunNews) => void) =>
  invoke<void>("watch_runs", { news: new Channel(onNews) });
export const prepareRun = (server: string, workflow: string) =>
  invoke<PreparedRun>("prepare_run", { server, workflow });
/** Goes through a workflow with the replies of the user instead of agents; `all` has the drawing that is tried out. */
export const tryWorkflow = (
  all: Pick<ProjectWorkflows, "agents" | "workflows">,
  workflow: string,
  input: string,
  given: readonly TrialReply[],
) => invoke<Trial>("try_workflow", { all, workflow, input, given });
/** Lets a model propose a workflow from a wish in words, see `WorkflowTool.draft`. */
export const draftWorkflow = (
  all: Pick<ProjectWorkflows, "agents" | "workflows">,
  workflow: string,
  wish: string,
  model: string | null,
  about: string,
) => invoke<WorkflowProposal>("draft_workflow", { all, workflow, wish, model, about });
export const stopDraft = () => invoke<void>("stop_draft");
/** Returns the id of the run. */
export const startRun = (start: RunStart) => invoke<string>("start_run", { start });
export const pauseRun = (run: string) => invoke<void>("pause_run", { run });
export const resumeRun = (run: string) => invoke<void>("resume_run", { run });
export const cancelRun = (run: string) => invoke<void>("cancel_run", { run });
export const decideRun = (run: string, step: string, round: number, approved: boolean, note: string) =>
  invoke<void>("decide_run", { run, step, round, approved, note });
/** Answers a question of an agent; without an option it is rejected. */
export const answerRun = (run: string, step: string, round: number, id: number, option: string | null) =>
  invoke<void>("answer_run", { run, step, round, id, option });
/** Answers a form of an agent, without values when the user does not want to. */
export const fillRun = (run: string, step: string, round: number, id: number, values: FormAnswer) =>
  invoke<void>("fill_run", { run, step, round, id, values });
/** Writes to the agent of a step, which reads it after its answer; `now` interrupts it. */
export const writeRun = (run: string, step: string, round: number, text: string, now: boolean) =>
  invoke<void>("write_run", { run, step, round, text, now });

/** The known persuader-servers; see src-tauri/src/servers.rs. */
export const listServers = () => invoke<[url: string, signedIn: boolean][]>("list_servers");

/** Signs in through the browser and returns the complete address; fails with `cancelled` after `cancelConnect`. */
export const connectServer = (url: string) => invoke<string>("connect_server", { url });

export const cancelConnect = () => invoke<void>("cancel_connect");

/** After the session has ended; the server stays among the known ones. */
export const forgetToken = (url: string) => invoke<void>("forget_token", { url });

/** Signs out there, as far as the server answers, and forgets the server. */
export const removeServer = (url: string) => invoke<void>("remove_server", { url });

/** Sends a request to the interface of a known server. */
export const requestServer = (url: string, method: string, path: string, body?: unknown) =>
  invoke<{ status: number; body: unknown }>("request_server", { url, method, path, body });

/** Asks where to save a file from a server; `content` is Base64. */
export const saveFile = (name: string, content: string) => invoke<void>("save_file", { name, content });

/** Asks where to save the extension with which Claude Desktop starts this program. Answers whether it was saved. */
export const saveMcpExtension = (url: string) => invoke<boolean>("save_mcp_extension", { url });

/** The JSON with which Claude Desktop starts this program for the boards of a server; see src-tauri/src/mcp.rs. */
export const mcpEntry = (url: string) => invoke<string>("mcp_entry", { url });

/** A topic of the knowledge on a persuader-server. The texts come from others. */
export interface Topic {
  id: string;
  key: string;
  name: string;
  description: string;
  /** Whether the user may change its documents. */
  can_edit: boolean;
  documents: number;
}

export interface ServerTopics {
  server: string;
  signed_in: boolean;
  topics: Topic[];
  /** Why there is no answer. */
  error: string | null;
}

/** A knowledge area whose documents are those of a topic; see src-tauri/src/topics.rs. */
export interface ConnectedTopic {
  scope: Scope;
  area: string;
  server: string;
  /** Key of the topic. */
  topic: string;
  name: string;
  /** When it was last synced, in seconds since 1970. */
  synced: number | null;
}

/** For a local change `upload` or `theirs` (that of the server), for a conflict `mine` or `theirs`. */
export type SyncChoice = "upload" | "mine" | "theirs";

/** What a sync did, and what is left for the user. */
export interface SyncReport {
  can_edit: boolean;
  downloaded: number;
  removed: number;
  uploaded: number;
  /** Local changes that the server does not have. */
  pending: { name: string; change: "added" | "changed" | "deleted" }[];
  /** Changed on both sides; `deleted` on the server. */
  conflicts: { name: string; deleted: boolean }[];
  failed: { name: string; message: string }[];
}

/** Asks all known persuader-servers. */
export const listTopics = () => invoke<ServerTopics[]>("list_topics");

/** The keys of the topics that belong to a project of a server. */
export const projectTopics = async ({ server, project }: ServerProject) => {
  const answer = await requestServer(server, "GET", `/api/v1/projects/${encodeURIComponent(project)}`);
  const { topics } = (answer.body ?? {}) as { topics?: { key: string }[] };
  return answer.status === 200 ? (topics ?? []).map(({ key }) => key) : [];
};

export const listConnectedTopics = (project: string) =>
  invoke<ConnectedTopic[]>("list_connected_topics", { project });

/** Loads no documents yet. Returns the name of the area as its folder is spelled. */
export const connectTopic = (project: string, scope: Scope, server: string, topic: string, area: string) =>
  invoke<string>("connect_topic", { project, scope, server, topic, area });

/** The documents stay on both sides. */
export const disconnectTopic = (project: string, { scope, area }: ConnectedTopic) =>
  invoke<void>("disconnect_topic", { project, scope, area });

/** Loads what is new. Only the documents in `choices` are changed on the server or replaced. */
export const syncTopic = (
  project: string,
  { scope, server, area }: ConnectedTopic,
  choices: Record<string, SyncChoice> = {},
) => invoke<SyncReport>("sync_topic", { project, scope, server, area, choices });

/** What a persuader-server tells by itself; the Rust side holds the connection and the token. */
export const connectLive =
  (url: string): Connect =>
  (onText, onEnd) => {
    const name = crypto.randomUUID();
    const texts = new Channel<string>(onText);
    invoke("open_live", { url, name, texts }).then(onEnd, onEnd);
    return {
      send: (text) => void invoke("send_live", { name, text }),
      close: () => void invoke("close_live", { name }),
    };
  };

/** Opens a link in the browser. */
export const openLink = (url: string) => openUrl(url);

export const chooseFolder = () => open({ directory: true, title: t("dialogs:openProject") });

/** One that a workspace gets besides its own. */
export const chooseMoreFolder = () => open({ directory: true, title: t("dialogs:addFolder") });

export const chooseFiles = (project: string) =>
  open({ multiple: true, defaultPath: project, title: t("dialogs:addFiles") });

export const confirmDelete = (name: string) =>
  ask(t("dialogs:delete.text", { name }), {
    title: t("dialogs:delete.title"),
    kind: "warning",
    okLabel: t("delete"),
    cancelLabel: t("dialogs:keep"),
  });

/** `assigned`: how many workspaces belong to a project of the server. */
export const confirmRemoveServer = (name: string, assigned: number) =>
  ask([t("dialogs:server.text"), assigned > 0 && t("dialogs:server.assigned", { count: assigned })].filter(Boolean).join(" "), {
    title: t("dialogs:server.title", { name }),
    kind: "warning",
    okLabel: t("dialogs:server.confirm"),
    cancelLabel: t("dialogs:keep"),
  });

/** Before documents that differ from the server are replaced by its version. */
export const confirmTheirs = (count: number) =>
  ask(t("dialogs:theirs.text", { count }), {
    title: t("dialogs:theirs.title"),
    kind: "warning",
    okLabel: t("dialogs:theirs.confirm"),
    cancelLabel: t("dialogs:keep"),
  });

export const confirmDiscard = () =>
  ask(t("dialogs:discard.text"), {
    title: t("dialogs:discard.title"),
    kind: "warning",
    okLabel: t("dialogs:discard.confirm"),
    cancelLabel: t("dialogs:discard.cancel"),
  });

export const confirmStop = (count: number) =>
  ask(t("dialogs:stop.text", { count }), {
    title: t("dialogs:stop.title"),
    kind: "warning",
    okLabel: t("dialogs:stop.confirm"),
    cancelLabel: t("dialogs:stop.cancel"),
  });

/** `loses`: something is gone for good. */
export const confirmRemove = (title: string, text: string, loses: boolean) =>
  ask(text, {
    title: t("dialogs:delete.titleNamed", { name: title }),
    kind: "warning",
    okLabel: loses ? t("dialogs:delete.confirmLoss") : t("delete"),
    cancelLabel: t("dialogs:keep"),
  });

const confirmBackground = () =>
  ask(t("dialogs:background.text"), {
    title: t("dialogs:background.title"),
    kind: "info",
    okLabel: t("dialogs:background.confirm"),
    cancelLabel: t("dialogs:background.cancel"),
  });

/** Tells the user something while they do not see the window. */
export const notify = (title: string, body: string) => invoke<void>("notify", { title, body });

/** What becomes of a window that is to close, see src-tauri/src/background.rs. */
type Closing = "close" | "hidden" | "ask";

/**
 * Keeps the window while workflows run, out of sight, and asks before it closes over unsaved changes or working
 * agents. `onHidden` hears when it is out of sight and when it is back.
 */
export async function guardClose(hasChanges: () => boolean, working: () => number, onHidden: (hidden: boolean) => void) {
  const mayEnd = async () =>
    (!hasChanges() || (await confirmDiscard())) && (working() === 0 || (await confirmStop(working())));
  const stops = await Promise.all([
    getCurrentWindow().onCloseRequested(async (event) => {
      const words = { open: t("workflows:background.open"), quit: t("workflows:background.quit") };
      const closing = await invoke<Closing>("close_window", { words });
      if (closing === "hidden") {
        event.preventDefault();
        onHidden(true);
      } else if (closing === "ask" && (await confirmBackground())) {
        event.preventDefault();
        await getCurrentWindow().minimize();
      } else if (!(await mayEnd())) event.preventDefault();
    }),
    listen("shown", () => onHidden(false)),
    // "Quit" in the menu of the icon.
    listen("quit", async () => {
      if (await mayEnd()) await getCurrentWindow().destroy();
    }),
  ]);
  return () => stops.forEach((stop) => stop());
}

export type ExtensionScope = "user" | "project";

/** The manifest of an extension; its values are untrusted. */
export interface ExtensionManifest {
  name: string;
  version: string;
  description: string;
  author: string;
  /** Empty or an https address. */
  homepage: string;
  requires: string;
  mcp_servers: JsonObject;
  profiles: JsonObject;
  hooks: { before_tool: ExtensionHook[]; after_tool: ExtensionHook[] };
}

/** A program or a WebAssembly component that checks tool calls. */
export interface ExtensionHook {
  /** Names of tools; `*` stands for any characters. */
  tools: string[];
  /** Missing with `wasm`. */
  command?: string;
  /** Instead of `command`: a file of the extension, which runs without access to files or the network. */
  wasm?: string;
  args: string[];
  env: Record<string, string>;
  /** Seconds. */
  timeout: number;
}

export interface Extension extends ExtensionManifest {
  scope: ExtensionScope;
  dir: string;
  /** `new` and `changed` wait for the user's decision. */
  state: "new" | "changed" | "on" | "off";
  /** Stands for the files as they are shown. */
  fingerprint: string;
  commands: string[];
  skills: string[];
  prompts: string[];
  /** Keys of the manifest that have no effect. */
  unknown: string[];
}

export interface ExtensionOverview {
  installed: Extension[];
  /** Folders that cannot be used and why. */
  problems: string[];
  catalog: ExtensionManifest[];
  /** Where they came from, by their folder, if that is known. */
  sources: Record<string, string>;
}

/** What a persuader-server offers. The texts come from others. */
export interface ServerOffers {
  server: string;
  extensions: {
    name: string;
    contents: { version?: string; description?: string; requires?: string };
    fingerprint: string;
    /** For `installExtension`. */
    source: string;
  }[];
  /** Why there is no answer. */
  error: string | null;
  signed_in: boolean;
}

export const listExtensions = (project: string | null) =>
  invoke<ExtensionOverview>("list_extensions", { project });

/** Asks all known persuader-servers. */
export const listOfferedExtensions = () => invoke<ServerOffers[]>("list_offered_extensions");

/** `source`: a name in the catalog, a folder, the address of a Git repository or the source of an offer. */
export const installExtension = (project: string | null, source: string, scope: ExtensionScope) =>
  invoke<ExtensionOverview>("install_extension", { project, source, scope });

/** Gets it again from `source`, or from where it came from if null; changed files need a new permission. */
export const updateExtension = (project: string | null, dir: string, source: string | null) =>
  invoke<ExtensionOverview>("update_extension", { project, dir, source });

/** Fails if the files are no longer those with this fingerprint. */
export const allowExtension = (project: string | null, dir: string, fingerprint: string) =>
  invoke<ExtensionOverview>("allow_extension", { project, dir, fingerprint });

export const turnOffExtension = (project: string | null, dir: string) =>
  invoke<ExtensionOverview>("turn_off_extension", { project, dir });

export const removeExtension = (project: string | null, dir: string) =>
  invoke<ExtensionOverview>("remove_extension", { project, dir });

export const chooseExtension = () => open({ directory: true, title: t("dialogs:chooseExtension") });
