// Workflows of agents on this computer: what the pages of a server (packages/projects) need to start and show runs.
// The Rust side goes through the workflows (src-tauri/src/workflows.rs); here are its news and the questions to the user.
import { Badge, Button, Checkbox, CodeBlock, Disclosure, Field, Message, Notice, Select, Textarea } from "@uxmichael/glut";
import {
  FormQuestion,
  isRunOver,
  RunList,
  useKept,
  useTask,
  type AgentServer,
  type FormAnswer,
  type OpenWorkflow,
  type WorkflowTool,
} from "@uxmichael/persuader-projects";
import { createContext, useCallback, useContext, useEffect, useId, useMemo, useState, useSyncExternalStore } from "react";
import {
  answerRun,
  cancelRun,
  chooseFolder,
  decideRun,
  draftWorkflow,
  fillRun,
  listWorktrees,
  notify,
  pauseRun,
  prepareRun,
  resumeRun,
  startRun,
  stopDraft,
  tryWorkflow,
  watchRuns,
  writeRun,
  type AgentQuestion,
  type Permission,
  type PreparedRun,
  type RunActivity,
  type RunNews,
  type WorkflowRun,
} from "./api";
import { isForm } from "./chat";
import { Question } from "./ChatView";
import { t as text, useTexts } from "./i18n";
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

/** The user does not see the window, so they hear of what matters from the system. */
let isHidden = false;

export function setHidden(hidden: boolean) {
  if (hidden === isHidden) return;
  isHidden = hidden;
  if (hidden) tellUser(text("workflows:background.title"), text("workflows:background.text"));
}

// Without notifications the window still shows everything once it is back.
const tellUser = (title: string, body: string) => void notify(title, body).catch(() => {});

/** Compares with what is known, so before `news` is taken over. */
function tellNews(news: RunNews) {
  if (news.type === "run") {
    const { id, name, state } = news.run;
    if (state === known.runs.get(id)?.state) return;
    if (state === "waiting" || state === "done" || state === "failed") {
      tellUser(name ?? "persuader", text(`workflows:background.${state}`));
    }
  } else {
    const before = known.activities.get(keyOf(news.run, news.step, news.round))?.permissions ?? [];
    const isNew = news.activity?.permissions.some(({ id }) => !before.some((other) => other.id === id));
    if (isNew) tellUser(known.runs.get(news.run)?.name ?? "persuader", text("workflows:background.asks"));
  }
}

function hear(news: RunNews) {
  if (isHidden) tellNews(news);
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
  isHidden = false;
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
  useComputer: () => useSettings().settings.computer ?? null,
  watchRuns: (workflow, onRuns) => {
    let last: unknown[] | undefined;
    const tell = () => {
      const runs = [...known.runs.values()].filter((run) => workflow === null || run.workflow_id === workflow);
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
  tryOut: tryWorkflow,
  draft: (all, workflow, wish, model, about, signal) => {
    signal.addEventListener("abort", () => void stopDraft(), { once: true });
    return draftWorkflow(all, workflow, wish, model, about);
  },
};

/** The runs on this computer that are not over, of all servers, the newest first. */
export function useOpenRuns(): WorkflowRun[] {
  const { runs } = useKnown();
  return useMemo(
    () =>
      [...runs.values()]
        .filter(({ state }) => !isRunOver(state))
        .sort((one, other) => other.started_at.localeCompare(one.started_at)),
    [runs],
  );
}

/** They can be stopped without a server, too. `onOpen` shows the pages of the server in use. */
export function OpenRuns({ onOpen }: { onOpen: (path: string) => void }) {
  const t = useTexts();
  const { settings } = useSettings();
  const runs = useOpenRuns();
  const asks = asking(useKnown().activities);
  return (
    <section className="p-stack p-stack--close">
      <h3 className="p-title">{t("workflows:open.title")}</h3>
      {runs.length === 0 && <p className="p-muted">{t("workflows:open.none")}</p>}
      <RunList
        label={t("workflows:open.title")}
        tool={WORKFLOW_TOOL}
        runs={runs.map((run) => {
          const isHere = run.server === settings.server;
          return {
            run: { ...run, asks: asks.get(run.id) },
            name: run.name,
            place: isHere ? undefined : new URL(run.server).host,
            onOpen: isHere ? () => onOpen(pathOf(run)) : undefined,
          };
        })}
      />
      <p className="p-muted">{t("workflows:open.background")}</p>
    </section>
  );
}

/** What the agent of a step does, and its questions one after the other. */
function Activity({ run, step, round }: { run: string; step: string; round: number }) {
  const t = useTexts();
  const activity = useKnown().activities.get(keyOf(run, step, round));
  const [error, setError] = useState<string | null>(null);
  const question = activity?.permissions[0];
  const decide = async ({ id }: Permission, option: Permission["options"][number] | null) => {
    setError(null);
    try {
      await answerRun(run, step, round, id, option?.optionId ?? null);
    } catch (reason) {
      setError(String(reason));
    }
  };
  const fill = async ({ id }: AgentQuestion, values: FormAnswer) => {
    setError(null);
    try {
      await fillRun(run, step, round, id, values);
      return true;
    } catch (reason) {
      setError(String(reason));
      return false;
    }
  };
  if (!activity) return null;
  return (
    <div className="p-stack">
      <p className="p-muted" role="status">
        {activity.tool ? t("workflows:tool", { tool: activity.tool }) : t("workflows:thinking")}
      </p>
      {activity.tools.length > 1 && (
        <Disclosure summary={t("workflows:did")}>
          <ol className="run-tools">
            {activity.tools.map((tool, index) => (
              <li key={index}>{tool}</li>
            ))}
          </ol>
        </Disclosure>
      )}
      {activity.text && <Markdown text={activity.text} />}
      {error !== null && <Notice kind="danger" title={t("workflows:failed")}>{error}</Notice>}
      {question &&
        (isForm(question) ? (
          <FormQuestion
            key={question.id}
            request={question}
            name={`${keyOf(run, step, round)} ${question.id}`}
            onAnswer={(values) => fill(question, values)}
          />
        ) : (
          <Question key={question.id} permission={question} onDecide={decide} />
        ))}
      {activity.notes.map((note, index) => (
        <Message key={index} own aria-label={t("workflows:write.yours")}>
          <p className="run-note">{note.text}</p>
          <Badge outline>{t(note.read ? "workflows:write.read" : "workflows:write.unread")}</Badge>
        </Message>
      ))}
      <Write key={keyOf(run, step, round)} run={run} step={step} round={round} asks={question !== undefined} />
    </div>
  );
}

/** Writes to the agent while it works. */
function Write({ run, step, round, asks }: { run: string; step: string; round: number; asks: boolean }) {
  const t = useTexts();
  const [message, setMessage] = useKept(`write ${keyOf(run, step, round)}`, "");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nothing = message.trim() === "";
  const send = async (now: boolean) => {
    if (nothing || sending) return;
    setSending(true);
    setError(null);
    try {
      await writeRun(run, step, round, message, now);
      setMessage("");
    } catch (reason) {
      setError(String(reason));
    }
    setSending(false);
  };
  return (
    <form
      className="p-stack p-stack--close"
      onSubmit={(event) => {
        event.preventDefault();
        void send(false);
      }}
    >
      <Field
        label={t("workflows:write.label")}
        hint={t(asks ? "workflows:write.hintAsks" : "workflows:write.hint")}
        error={error}
        live
      >
        {(control) => (
          <Textarea
            {...control}
            rows={2}
            maxLength={20000}
            readOnly={sending}
            value={message}
            onChange={({ target }) => setMessage(target.value)}
            onKeyDown={(event) => {
              if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
              event.preventDefault();
              void send(false);
            }}
          />
        )}
      </Field>
      <div className="p-row">
        <Button small type="submit" variant="primary" purpose="start" disabled={nothing || sending}>
          {t("workflows:write.send")}
        </Button>
        <Button small disabled={nothing || sending} onClick={() => void send(true)}>
          {t("workflows:write.now")}
        </Button>
      </div>
    </form>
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
  // Whoever looks something up on another page finds what they have written.
  const draft = `start ${server} ${workflow.id}`;
  const [task, setTask, forgetTask] = useTask(workflow.id);
  const [ownWorktree, setOwnWorktree, forgetWorktree] = useKept(`${draft} worktree`, false);
  const [allowed, setAllowed] = useState(false);
  const { projects, workspaceProjects } = settings;
  const assigned = projects.filter((path) => {
    const own = workspaceProjects[path];
    return own?.server === server && own.project === workflow.project.id;
  });
  const [workspace, setWorkspace, forgetWorkspace] = useKept(`${draft} workspace`, assigned[0] ?? "");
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
      for (const forget of [forgetTask, forgetWorktree, forgetWorkspace]) forget();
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
