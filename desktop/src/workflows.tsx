// Workflows of agents on this computer: what the pages of a server (packages/projects) need to start and show runs.
// The Rust side goes through the workflows (src-tauri/src/workflows); here are its news and the questions to the user.
import { Button, Checkbox, CodeBlock, Field, Notice, Select, Textarea } from "@uxmichael/glut";
import type { AgentServer, OpenWorkflow, WorkflowTool } from "@uxmichael/persuader-projects";
import { createContext, useCallback, useContext, useEffect, useId, useMemo, useState, useSyncExternalStore } from "react";
import {
  answerRun,
  cancelRun,
  chooseFolder,
  decideRun,
  listWorktrees,
  pauseRun,
  prepareRun,
  resumeRun,
  startRun,
  watchRuns,
  type Permission,
  type PreparedRun,
  type RunActivity,
  type RunNews,
  type WorkflowRun,
} from "./api";
import { Question } from "./ChatView";
import { useTexts } from "./i18n";
import { LibraryModelInput, listingOf, NO_LIBRARY, type LibraryState } from "./library";
import { Markdown } from "./markdown";
import { useSettings } from "./settings";
import { folderName } from "./tasks";

// The Rust side has one listener, so all parts of the window share what it says.

interface Known {
  runs: ReadonlyMap<string, WorkflowRun>;
  /** By run, step and round. */
  activities: ReadonlyMap<string, RunActivity>;
}

const NOTHING: Known = { runs: new Map(), activities: new Map() };
let known = NOTHING;
let started = false;
const listeners = new Set<() => void>();

const keyOf = (run: string, step: string, round: number) => `${run} ${step} ${round}`;

function hear(news: RunNews) {
  if (news.type === "run") {
    known = { ...known, runs: new Map(known.runs).set(news.run.id, news.run) };
  } else {
    const activities = new Map(known.activities);
    const key = keyOf(news.run, news.step, news.round);
    if (news.activity) activities.set(key, news.activity);
    else activities.delete(key);
    known = { ...known, activities };
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!started) {
    started = true;
    // Without it there are no runs here; the pages still show those of the server.
    watchRuns(hear).catch(() => (started = false));
  }
  return () => void listeners.delete(listener);
}

const useKnown = () => useSyncExternalStore(subscribe, () => known);

/** For tests: forgets everything and asks again. */
export function forgetRuns() {
  known = NOTHING;
  started = false;
  listeners.clear();
}

/** By run: the steps whose agents wait for an answer. */
function asking(activities: Known["activities"]): Map<string, string[]> {
  const asks = new Map<string, string[]>();
  for (const [key, { permissions }] of activities) {
    const [run, step] = key.split(" ") as [string, string];
    if (permissions.length > 0) asks.set(run, [...(asks.get(run) ?? []), step]);
  }
  return asks;
}

/** A run that cannot go on without the user, except the one at `path`. */
export function useWaitingRun(server: string | null, path: string | null): WorkflowRun | undefined {
  const { runs, activities } = useKnown();
  const asks = asking(activities);
  return [...runs.values()].find(
    (run) =>
      run.server === server &&
      pathOf(run) !== path &&
      (asks.has(run.id) || (run.state !== "paused" && run.state !== "cancelled" && run.records.some(({ state }) => state === "waiting"))),
  );
}

export const pathOf = (run: WorkflowRun) => `/workflows/${run.workflow_id}/runs/${run.id}`;

interface Surroundings {
  /** The address of the server whose pages are shown. */
  server: string;
  library: LibraryState;
}
const Around = createContext<Surroundings>({ server: "", library: NO_LIBRARY });
export const WorkflowSurroundings = Around.Provider;

export const WORKFLOW_TOOL: WorkflowTool = {
  ModelField: ({ value, onChange, ...input }) => {
    const { library } = useContext(Around);
    return (
      <LibraryModelInput {...input} library={library} value={value ?? ""} onChange={(model) => onChange(model || null)} />
    );
  },
  StartForm,
  watchRuns: (workflow, onRuns) => {
    let last: unknown[] | undefined;
    const tell = () => {
      const runs = [...known.runs.values()].filter((run) => run.workflow_id === workflow);
      const asks = asking(known.activities);
      // Most news are about something else.
      const state = runs.flatMap((run) => [run, asks.get(run.id)?.join()]);
      if (last && last.length === state.length && last.every((part, index) => part === state[index])) return;
      last = state;
      onRuns(runs.map((run) => ({ ...run, asks: asks.get(run.id) })));
    };
    const stop = subscribe(tell);
    tell();
    return stop;
  },
  pause: pauseRun,
  resume: resumeRun,
  cancel: cancelRun,
  decide: decideRun,
  Activity,
};

/** What the agent of a step does, and its questions one after the other. */
function Activity({ run, step, round }: { run: string; step: string; round: number }) {
  const t = useTexts();
  const activity = useKnown().activities.get(keyOf(run, step, round));
  const [error, setError] = useState<string | null>(null);
  const permission = activity?.permissions[0];
  const decide = async ({ id }: Permission, option: Permission["options"][number] | null) => {
    setError(null);
    try {
      await answerRun(run, step, round, id, option?.optionId ?? null);
    } catch (reason) {
      setError(String(reason));
    }
  };
  if (!activity) return null;
  return (
    <div className="p-stack">
      <p className="p-muted" role="status">
        {activity.tool ? t("workflows:tool", { tool: activity.tool }) : t("workflows:thinking")}
      </p>
      {activity.text && <Markdown text={activity.text} />}
      {error !== null && <Notice kind="danger" title={t("workflows:failed")}>{error}</Notice>}
      {permission && <Question key={permission.id} permission={permission} onDecide={decide} />}
    </div>
  );
}

/** What an MCP server runs or where it is, as the user has to see it. */
const definitionOf = (server: AgentServer) =>
  "command" in server ? [server.command, ...(server.args ?? [])].map(quoted).join(" ") : server.url;
const quoted = (word: string) => (/^[\w@%+=:,./\\-]+$/.test(word) ? word : JSON.stringify(word));
const variablesOf = (server: AgentServer) =>
  "command" in server ? (server.env ?? []) : server.token_env ? [server.token_env] : [];

const OTHER = "other folder";

/** Asks for what a run needs. Nothing of the workflow runs before the click on "Start". */
function StartForm({ workflow, onStarted }: { workflow: OpenWorkflow; onStarted: (run: string) => void }) {
  const t = useTexts();
  const hint = useId();
  const { server, library } = useContext(Around);
  const { settings } = useSettings();
  const { loadOnce } = library;
  const [prepared, setPrepared] = useState<PreparedRun | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [task, setTask] = useState("");
  const [ownWorktree, setOwnWorktree] = useState(false);
  const [allowed, setAllowed] = useState(false);
  const { projects, workspaceProjects } = settings;
  const assigned = projects.filter((path) => {
    const own = workspaceProjects[path];
    return own?.server === server && own.project === workflow.project.id;
  });
  const [workspace, setWorkspace] = useState(assigned[0] ?? "");
  // A folder without Git is fine, too; then the agents work right in it.
  const [splittable, setSplittable] = useState(true);
  useEffect(() => {
    if (workspace === "") return;
    let isCurrent = true;
    listWorktrees(workspace).then(
      (found) => isCurrent && setSplittable(!found?.problem),
      () => isCurrent && setSplittable(false),
    );
    return () => void (isCurrent = false);
  }, [workspace]);
  const folders = [...new Set([...assigned, ...projects, workspace])].filter((path) => path !== "");

  const prepare = useCallback(() => {
    setFailure(null);
    prepareRun(server, workflow.id).then(setPrepared, (reason) => setFailure(String(reason)));
  }, [server, workflow.id]);
  useEffect(prepare, [prepare]);
  useEffect(loadOnce, [loadOnce]);
  const missingModels = useMemo(
    () => (prepared?.models ?? []).filter((model) => listingOf(model, library).state === "unlisted"),
    [prepared, library],
  );

  if (failure !== null) {
    return (
      <Notice kind="danger" title={t("workflows:unprepared")}>
        <p>{failure}</p>
        <Button small onClick={prepare}>
          {t("workflows:retry")}
        </Button>
      </Notice>
    );
  }
  if (!prepared) return <p className="p-muted" role="status">{t("workflows:loading")}</p>;
  if (prepared.version !== workflow.version) {
    return (
      <Notice kind="warn" title={t("workflows:changed")}>
        {t("workflows:changedHint")}
      </Notice>
    );
  }
  if (prepared.problem !== null) {
    return (
      <Notice kind="danger" title={t("workflows:blocked")}>
        {prepared.problem}
      </Notice>
    );
  }
  const unknown = prepared.servers.filter((entry) => !entry.allowed);
  const missing = [...new Set(prepared.servers.flatMap((entry) => entry.missing))];

  const start = async () => {
    setStarting(true);
    setError(null);
    try {
      const run = await startRun({
        server,
        workflow: workflow.id,
        version: workflow.version,
        workspace,
        task,
        ownWorktree: ownWorktree && splittable,
        replaced: missingModels,
        allowed: allowed ? unknown.map((entry) => entry.server) : [],
      });
      onStarted(run);
    } catch (reason) {
      setError(String(reason));
      setStarting(false);
    }
  };
  return (
    <form
      className="p-stack"
      onSubmit={(event) => {
        event.preventDefault();
        void start();
      }}
    >
      <Field label={t("workflows:input")} hint={t("workflows:inputHint")}>
        {(control) => (
          <Textarea {...control} rows={5} maxLength={20000} value={task} onChange={({ target }) => setTask(target.value)} />
        )}
      </Field>
      <Field label={t("workflows:workspace")} hint={t("workflows:workspaceHint")}>
        {(control) => (
          <Select
            {...control}
            required
            title={workspace}
            value={workspace}
            onChange={async ({ target }) => {
              const path = target.value === OTHER ? await chooseFolder() : target.value;
              if (path) setWorkspace(path);
            }}
          >
            <option value="" disabled hidden>
              {t("workflows:chooseWorkspace")}
            </option>
            {folders.map((path) => (
              <option key={path} value={path} title={path}>
                {folderName(path)}
              </option>
            ))}
            <option value={OTHER}>{t("workflows:otherFolder")}</option>
          </Select>
        )}
      </Field>
      {splittable ? (
        <div className="p-stack p-stack--close">
          <Checkbox
            checked={ownWorktree}
            aria-describedby={hint}
            onChange={({ target }) => setOwnWorktree(target.checked)}
          >
            {t("workflows:ownWorktree")}
          </Checkbox>
          <p className="p-muted" id={hint}>
            {t("workflows:ownWorktreeHint")}
          </p>
        </div>
      ) : (
        <p className="p-muted">{t("workflows:noWorktree")}</p>
      )}
      {prepared.changes_project.length > 0 && (
        <Notice
          kind="info"
          title={t("workflows:changesProject", {
            count: prepared.changes_project.length,
            agents: prepared.changes_project.join(", "),
            project: workflow.project.name,
          })}
        >
          {t("workflows:changesProjectHint")}
        </Notice>
      )}
      {missingModels.length > 0 && (
        <Notice
          kind="warn"
          title={t("workflows:modelsMissing", { count: missingModels.length, models: missingModels.join(", ") })}
        >
          {t("workflows:modelsHint")}
        </Notice>
      )}
      {unknown.length > 0 && (
        <Notice kind="warn" title={t("workflows:servers")}>
          <div className="p-stack">
            <p>{t("workflows:serversHint")}</p>
            {unknown.map(({ agent, server }) => (
              <div key={`${agent} ${server.name}`} className="p-stack p-stack--close">
                <strong>{t("workflows:usedBy", { server: server.name, agent })}</strong>
                <CodeBlock wrap tabIndex={0} aria-label={server.name}>
                  {definitionOf(server)}
                </CodeBlock>
                {variablesOf(server).length > 0 && (
                  <span>{t("workflows:variables", { names: variablesOf(server).join(", ") })}</span>
                )}
              </div>
            ))}
            <Checkbox required checked={allowed} onChange={({ target }) => setAllowed(target.checked)}>
              {t("workflows:allow")}
            </Checkbox>
          </div>
        </Notice>
      )}
      {missing.length > 0 && (
        <Notice kind="warn" title={t("workflows:missing", { names: missing.join(", ") })}>
          {t("workflows:missingHint")}
        </Notice>
      )}
      {error !== null && (
        <Notice kind="danger" title={t("workflows:failed")}>
          {error}
        </Notice>
      )}
      <div className="p-row">
        <Button
          type="submit"
          variant="primary"
          purpose="start"
          disabled={starting || workspace === "" || (unknown.length > 0 && !allowed)}
        >
          {t("workflows:start")}
        </Button>
      </div>
    </form>
  );
}
