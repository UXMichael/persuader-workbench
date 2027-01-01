import {
  ArrowLeftIcon,
  Badge,
  Button,
  Drawer,
  Emblem,
  Entry,
  EntryList,
  Field,
  FLOW_STEP,
  FlowChart,
  Input,
  Notice,
  Segment,
  TextLink,
  type FlowSelection,
} from "@uxmichael/glut";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import type { ApiFailure } from "../api.ts";
import { useProjects, type LocalRun } from "../context.tsx";
import { useAction, useFailureText, useLoaded } from "../hooks.ts";
import { MARKS, STEP_MARKS } from "../kinds.tsx";
import { useNews } from "../news.ts";
import { AgentForm } from "../parts/AgentForm.tsx";
import { chartLines, chartSteps, problemText, RunStateBadge, useLocalRuns, useRunnerControl } from "../parts/flow.tsx";
import { DraftView } from "../parts/DraftView.tsx";
import { isAtField, NameFields } from "../parts/NameFields.tsx";
import { Question } from "../parts/Question.tsx";
import { RunView, roundOf } from "../parts/RunView.tsx";
import { StartRun, useCanStart } from "../parts/StartRun.tsx";
import { Schedules } from "../parts/Schedules.tsx";
import { LineForm, StepForm } from "../parts/StepForm.tsx";
import { TrialView } from "../parts/TrialView.tsx";
import { useUsedBy } from "../parts/usedBy.ts";
import { modelsOf } from "../parts/Workflows.tsx";
import { tidied } from "../templates.ts";
import { useDates, useTexts } from "../texts.ts";
import { useQuestions } from "../work.ts";
import {
  connected,
  freeName,
  INPUT,
  isFault,
  isOfAgent,
  isRunOver,
  isSameDefinition,
  MAX_ROUNDS,
  newStep,
  placeholder,
  problemsOf,
  START,
  STEP_KINDS,
  withoutLine,
  withoutStep,
  type Definition,
  type OpenWorkflow,
  type ProjectWorkflows,
  type Run,
  type StepKind,
} from "../workflows.ts";

/** What somebody has changed and not saved. */
interface Draft {
  name: string;
  description: string;
  definition: Definition;
  /** What was changed. */
  base: OpenWorkflow;
  /** What it was before each change, for "undo". */
  past: Definition[];
}

/** Drawings that are not saved stay while the user is on another page of the application. */
const drafts = new Map<string, Draft>();
export const forgetDrafts = () => drafts.clear();

const MAX_PAST = 100;

const draftOf = (base: OpenWorkflow): Draft => ({
  name: base.name,
  description: base.description,
  definition: base.definition,
  base,
  past: [],
});
const isChanged = ({ base, name, description, definition }: Draft) =>
  name !== base.name || description !== base.description || !isSameDefinition(definition, base.definition);

type Side = "settings" | "history" | "problems" | "run" | "schedules" | { agent: string | null; step: string } | null;

interface Page {
  workflow: OpenWorkflow;
  all: ProjectWorkflows;
}

/** A workflow of agents: drawing it, and what its runs do. */
export function WorkflowPage({ id, run }: { id: string; run: string | null }) {
  const { api } = useProjects();
  const word = useFailureText();
  const { value, error, reload } = useLoaded(
    useCallback(async (): Promise<Page> => {
      const workflow = await api.getWorkflow(id);
      return { workflow, all: await api.getWorkflows(workflow.project.id) };
    }, [api, id]),
  );
  useNews(reload);
  if (!value) return error ? <Notice kind="danger" title={word(error)} /> : null;
  return run ? <OneRun key={run} id={run} page={value} /> : <Editor page={value} onChanged={reload} />;
}

function Head({ page, name, children }: { page: Page; name: string; children: ReactNode }) {
  const { navigate } = useProjects();
  const { project } = page.workflow;
  return (
    <header className="p-board-head">
      <Emblem {...MARKS.workflow} />
      <div>
        <TextLink
          accent={MARKS.project.accent}
          icon={<ArrowLeftIcon />}
          onClick={() => navigate(`/projects/${project.id}`)}
        >
          {project.name}
        </TextLink>
        <h2 className="p-board-title">{name}</h2>
      </div>
      {children}
    </header>
  );
}

function Editor({ page, onChanged }: { page: Page; onChanged: () => void }) {
  const { workflow, all } = page;
  const { id, project, work } = workflow;
  const { api, navigate, workflows: tool } = useProjects();
  const hasStart = useCanStart()(all);
  const t = useTexts();
  const word = useFailureText();
  const usedBy = useUsedBy();
  const formatDate = useDates();
  const [draft, setDraft] = useState(() => drafts.get(id) ?? draftOf(workflow));
  const [selection, setSelection] = useState<FlowSelection>(null);
  const [side, setSide] = useState<Side>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [trying, setTrying] = useState(false);
  const [drafting, setDrafting] = useState(false);
  const { failure, run } = useAction();
  const changed = isChanged(draft);
  const schedules = (all.schedules ?? []).filter(({ workflow_id }) => workflow_id === id);
  // They need a runner; an older server knows none.
  const hasSchedules = all.schedules !== undefined && (schedules.length > 0 || (work && !!all.runners?.length));
  // A new version of somebody else appears by itself, but never over a drawing that is not saved.
  const isBehind = workflow.version > draft.base.version;
  if (isBehind && !changed) setDraft(draftOf(workflow));
  useEffect(() => {
    if (changed) drafts.set(id, draft);
    else drafts.delete(id);
  }, [id, draft, changed]);

  const { definition } = draft;
  const problems = problemsOf(definition);
  const others = all.workflows.filter((other) => other.id !== id);
  const named = { agents: all.agents, workflows: others };
  const update = (next: Definition) =>
    setDraft((draft) => ({
      ...draft,
      definition: next,
      past: [...draft.past, draft.definition].slice(-MAX_PAST),
    }));
  const undo = () =>
    setDraft((draft) =>
      draft.past.length === 0
        ? draft
        : { ...draft, definition: draft.past.at(-1)!, past: draft.past.slice(0, -1) },
    );
  const choose = (selection: FlowSelection) => {
    setSelection(selection);
    setSide(null);
  };
  const show = (side: Side) => {
    setSelection(null);
    setSide(side);
  };

  const add = (kind: StepKind) => {
    const from = selection && "step" in selection ? selection.step : definition.steps.length === 0 ? START : null;
    const before = from === START ? definition.start : definition.steps.find((step) => step.id === from);
    const place = before
      ? { x: before.x + (from === START ? 104 : FLOW_STEP.width) + 88, y: before.y }
      : { x: definition.start.x, y: Math.max(0, ...definition.steps.map(({ y }) => y)) + FLOW_STEP.height + 36 };
    if (from === START) place.y = Math.max(0, place.y - 26);
    const isTaken = () =>
      definition.steps.some(
        ({ x, y }) => Math.abs(x - place.x) < FLOW_STEP.width && Math.abs(y - place.y) < FLOW_STEP.height + 12,
      );
    while (isTaken()) place.y += FLOW_STEP.height + 36;
    const step = newStep(kind, freeName(definition.steps, t(`flow.shortName.${kind}`)), place);
    const next = { ...definition, steps: [...definition.steps, step] };
    update(from ? connected(next, from, step.id) : next);
    choose({ step: step.id });
  };

  /** `version` is the one it replaces. */
  const save = async (version = draft.base.version) => {
    setSaving(true);
    const { name, description, definition } = draft;
    const saved = await run(() => api.updateWorkflow(id, version, { name, description, definition }));
    if (saved) {
      const base = { ...draft.base, name, description, definition, version: version + 1 };
      setDraft((draft) => ({ ...draft, base }));
    }
    setSaving(false);
    onChanged();
    return saved;
  };
  const discard = () => {
    setDraft(draftOf(workflow));
    choose(null);
  };

  const step = selection && "step" in selection ? definition.steps.find(({ id }) => id === selection.step) : undefined;
  const line = selection && "line" in selection ? definition.lines.find(({ id }) => id === selection.line) : undefined;
  const isAtStart = selection !== null && "step" in selection && selection.step === START;
  const agentSide = side !== null && typeof side === "object" ? side : null;
  const isOpen = step !== undefined || line !== undefined || isAtStart || side !== null;
  const canStart = problems.length === 0 && !changed;
  const used = failure && usedBy(failure);
  const outdated = isBehind && changed;

  if (trying && tool?.tryOut && problems.length === 0) {
    return (
      <div className="p-page">
        <Head page={page} name={draft.name}>
          <Badge tone="info">{t("trial.title")}</Badge>
          <div className="p-row p-board-actions p-flow-actions">
            <Button small onClick={() => setTrying(false)}>
              {t("trial.back")}
            </Button>
          </div>
        </Head>
        <TrialView id={id} label={draft.name} definition={definition} all={all} tryOut={tool.tryOut} />
      </div>
    );
  }

  if (drafting && tool?.draft && work) {
    return (
      <div className="p-page">
        <Head page={page} name={draft.name}>
          <Badge tone="info">{t("draft.title")}</Badge>
          <div className="p-row p-board-actions p-flow-actions">
            <Button small onClick={() => setDrafting(false)}>
              {t("draft.back")}
            </Button>
          </div>
        </Head>
        <DraftView
          id={id}
          label={draft.name}
          definition={definition}
          all={all}
          project={project.name}
          draft={tool.draft}
          ModelField={tool.ModelField}
          onTake={(definition) => {
            update(definition);
            setDrafting(false);
            // The new agents have names only then.
            onChanged();
          }}
        />
      </div>
    );
  }

  return (
    <div
      className="p-page"
      onKeyDown={(event) => {
        const isField = (event.target as Element).closest("input, textarea, select");
        if (event.key !== "z" || !(event.ctrlKey || event.metaKey) || event.shiftKey || isField || !work) return;
        event.preventDefault();
        undo();
      }}
    >
      <Head page={page} name={draft.name}>
        {changed ? (
          <Badge tone="warn">{t("flow.unsaved")}</Badge>
        ) : (
          <Badge outline>{t("flow.version", { version: draft.base.version })}</Badge>
        )}
        <div className="p-row p-board-actions p-flow-actions">
          {problems.length > 0 ? (
            <Button small onClick={() => show("problems")}>
              {t("flow.gaps", { count: problems.length })}
            </Button>
          ) : (
            <Badge state="done">{t("flow.ready")}</Badge>
          )}
          <Button small onClick={() => show("history")}>
            {t("flow.history")}
          </Button>
          {hasSchedules && (
            <Button small onClick={() => show("schedules")}>
              {schedules.length > 0 ? `${t("schedules.title")} (${schedules.length})` : t("schedules.title")}
            </Button>
          )}
          {work && tool?.draft && (
            <Button small onClick={() => setDrafting(true)}>
              {t("draft.start")}
            </Button>
          )}
          {tool?.tryOut && (
            <Button
              small
              disabled={problems.length > 0}
              title={problems.length > 0 ? t("flow.gapsNote") : undefined}
              onClick={() => setTrying(true)}
            >
              {t("trial.start")}
            </Button>
          )}
          {work && (
            <>
              <Button small onClick={() => show("settings")}>
                {t("flow.settings")}
              </Button>
              {changed && (
                <Button small onClick={discard}>
                  {t("flow.discard")}
                </Button>
              )}
              <Button
                small
                variant={changed ? "primary" : undefined}
                disabled={!changed || outdated || problems.some(isFault)}
                state={saving ? "loading" : undefined}
                onClick={() => void save()}
              >
                {t(saving ? "saving" : "save")}
              </Button>
              {hasStart && (
                <Button
                  small
                  purpose="start"
                  variant={canStart ? "primary" : undefined}
                  disabled={!canStart}
                  title={problems.length > 0 ? t("flow.gapsNote") : changed ? t("flow.saveFirst") : undefined}
                  onClick={() => show("run")}
                >
                  {t("flow.startRun")}
                </Button>
              )}
            </>
          )}
        </div>
      </Head>
      {used && <Notice kind="danger" title={used} />}
      {failure && !used && !outdated && !isAtField(failure) && <Notice kind="danger" title={word(failure)} />}
      {outdated && (
        <Notice kind="warn" title={t("flow.outdated", { name: workflow.author ?? t("flow.someone") })}>
          <p>{t("flow.outdatedNote")}</p>
          <div className="p-row">
            <Button small onClick={discard}>
              {t("flow.takeTheirs")}
            </Button>
            <Button small disabled={saving} onClick={() => void save(workflow.version)}>
              {t("flow.keepMine")}
            </Button>
          </div>
        </Notice>
      )}
      {!work && <Notice kind="info" title={t("flow.viewOnly")} />}
      <div className={isOpen ? "p-flow p-flow--open" : "p-flow"}>
        <FlowChart
          label={draft.name}
          steps={chartSteps(definition, named, t, { problems })}
          lines={chartLines(definition, t)}
          value={selection}
          onChange={choose}
          {...(work && {
            onMove: (step: string, x: number, y: number) =>
              update(
                step === START
                  ? { ...definition, start: { x, y } }
                  : { ...definition, steps: definition.steps.map((one) => (one.id === step ? { ...one, x, y } : one)) },
              ),
            onConnect: (from: string, to: string) => update(connected(definition, from, to)),
            onRemove: (what: NonNullable<FlowSelection>) => {
              update("step" in what ? withoutStep(definition, what.step) : withoutLine(definition, what.line));
              choose(null);
            },
            toolbar: (
              <>
                {STEP_KINDS.map((kind) => (
                  <Button
                    key={kind}
                    small
                    purpose="start"
                    icon={STEP_MARKS[kind].icon}
                    aria-label={t("flow.add", { kind: t(`flow.kind.${kind}`) })}
                    onClick={() => add(kind)}
                  >
                    {t(`flow.kind.${kind}`)}
                  </Button>
                ))}
                <Button small disabled={draft.past.length === 0} onClick={undo}>
                  {t("flow.undo")}
                </Button>
                <Button
                  small
                  disabled={definition.steps.length === 0}
                  onClick={() => update(tidied(definition))}
                >
                  {t("flow.tidy")}
                </Button>
              </>
            ),
          })}
        />
        {step && (
          <Drawer
            key={step.id}
            className="p-flow-side"
            title={step.name}
            meta={<Badge kind={STEP_MARKS[step.kind]}>{t(`flow.kind.${step.kind}`)}</Badge>}
            onClose={() => choose(null)}
          >
            <StepForm
              {...named}
              step={step}
              definition={definition}
              disabled={!work}
              problems={problems}
              onChange={update}
              onAgent={(agent) => setSide({ agent, step: step.id })}
            />
          </Drawer>
        )}
        {line && (
          <Drawer key={line.id} className="p-flow-side" title={t("flow.wayTo", { name: definition.steps.find(({ id }) => id === line.to)?.name ?? "" })} onClose={() => choose(null)}>
            <LineForm
              {...named}
              line={line}
              definition={definition}
              disabled={!work}
              problems={problems}
              onChange={update}
            />
          </Drawer>
        )}
        {isAtStart && (
          <Drawer className="p-flow-side" title={t("flow.start")} onClose={() => choose(null)}>
            <p className="p-muted">{t("flow.startHint", { input: placeholder(INPUT) })}</p>
          </Drawer>
        )}
        {side === "problems" && (
          <Drawer className="p-flow-side" title={t("flow.gapsTitle")} onClose={() => show(null)}>
            <Problems definition={definition} onOpen={choose} />
          </Drawer>
        )}
        {side === "settings" && (
          <Drawer className="p-flow-side" title={t("flow.settings")} onClose={() => show(null)}>
            <div className="p-stack">
              <NameFields
                name={draft.name}
                onName={(name) => setDraft({ ...draft, name })}
                description={draft.description}
                onDescription={(description) => setDraft({ ...draft, description })}
                failure={failure}
              />
              <Rounds value={definition.max_rounds} onChange={(max_rounds) => update({ ...definition, max_rounds })} />
              {deleting ? (
                <Question
                  title={t("flow.deleteQuestion", { name: workflow.name })}
                  note={t("flow.deleteNote")}
                  yes={t("flow.deleteAction")}
                  onYes={async () => {
                    setDeleting(false);
                    if (!(await run(() => api.deleteWorkflow(id)))) return;
                    drafts.delete(id);
                    navigate(`/projects/${project.id}`);
                  }}
                  onNo={() => setDeleting(false)}
                />
              ) : (
                <div className="p-row">
                  <Button small variant="danger" onClick={() => setDeleting(true)}>
                    {t("flow.deleteAction")}
                  </Button>
                </div>
              )}
            </div>
          </Drawer>
        )}
        {side === "history" && (
          <Drawer className="p-flow-side" title={t("flow.history")} onClose={() => show(null)}>
            <History
              workflow={workflow}
              onRestore={work ? (definition) => {
                update(definition);
                show(null);
              } : undefined}
            />
          </Drawer>
        )}
        {side === "schedules" && (
          <Drawer className="p-flow-side" title={t("schedules.title")} onClose={() => show(null)}>
            <Schedules
              workflow={workflow}
              all={all}
              problem={problems.length > 0 ? t("flow.gapsNote") : changed ? t("schedules.unsaved") : undefined}
              onChanged={onChanged}
            />
          </Drawer>
        )}
        {side === "run" && hasStart && (
          <Drawer
            className="p-flow-side"
            title={t("flow.startTitle", { name: workflow.name })}
            meta={t("flow.savedBy", {
              version: workflow.version,
              name: workflow.author ?? t("items.formerUser"),
              date: formatDate(workflow.updated_at),
            })}
            onClose={() => show(null)}
          >
            <StartRun key={id} workflow={workflow} all={all} onStarted={(run) => navigate(`/workflows/${id}/runs/${run}`)} />
          </Drawer>
        )}
        {agentSide && (
          <Drawer
            key={agentSide.agent}
            className="p-flow-side"
            title={
              agentSide.agent
                ? t("agents.editTitle", { name: all.agents.find((agent) => agent.id === agentSide.agent)?.name ?? "" })
                : t("agents.new")
            }
            onClose={() => setSide(null)}
          >
            <AgentForm
              project={project.id}
              agent={all.agents.find((agent) => agent.id === agentSide.agent) ?? null}
              projectAccess={!!all.project_access}
            models={modelsOf(all.agents)}
              onDone={(agent) => {
                // A new one is for the step that asked for it.
                if (!agentSide.agent) {
                  const steps = definition.steps.map((one) =>
                    one.id === agentSide.step && "agent" in one ? { ...one, agent } : one,
                  );
                  update({ ...definition, steps });
                }
                setSide(null);
                onChanged();
              }}
              onDeleted={() => {
                setSide(null);
                onChanged();
              }}
            />
          </Drawer>
        )}
      </div>
      {!hasStart && work && <p className="p-muted">{t("flow.onlyWorkbench")}</p>}
    </div>
  );
}

function Problems({ definition, onOpen }: { definition: Definition; onOpen: (selection: FlowSelection) => void }) {
  const t = useTexts();
  const word = problemText(t);
  const problems = problemsOf(definition);
  return (
    <div className="p-stack">
      <p className="p-muted">{problems.length > 0 ? t("flow.gapsNote") : t("flow.ready")}</p>
      <EntryList aria-label={t("flow.gapsTitle")}>
        {problems.map((problem, index) => {
          const line = definition.lines.find(({ id }) => id === problem.at);
          const id = line?.from ?? problem.at;
          const title = definition.steps.find((step) => step.id === id)?.name ?? t("flow.start");
          return (
            <Entry
              key={index}
              title={title}
              description={word(problem)}
              actions={
                <Button small aria-label={`${t("flow.openIt")}: ${title}`} onClick={() => onOpen({ step: id })}>
                  {t("flow.openIt")}
                </Button>
              }
            />
          );
        })}
      </EntryList>
    </div>
  );
}

function Rounds({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  const t = useTexts();
  const [text, setText] = useState(String(value));
  const number = Number(text);
  const isFine = Number.isInteger(number) && number >= 1 && number <= MAX_ROUNDS;
  return (
    <Field
      label={t("flow.maxRounds")}
      hint={t("flow.maxRoundsHint")}
      error={isFine ? undefined : t("flow.badRounds", { max: MAX_ROUNDS })}
    >
      {(control) => (
        <Input
          {...control}
          type="number"
          min={1}
          max={MAX_ROUNDS}
          value={text}
          onChange={({ target }) => {
            setText(target.value);
            const next = Number(target.value);
            if (Number.isInteger(next) && next >= 1 && next <= MAX_ROUNDS) onChange(next);
          }}
        />
      )}
    </Field>
  );
}

/** Those on this computer know more than the server. */
const joined = (local: readonly LocalRun[], server: readonly Run[]): Run[] =>
  [...local, ...server.filter(({ id }) => !local.some((run) => run.id === id))].sort((one, other) =>
    other.started_at.localeCompare(one.started_at),
  );

function History({ workflow, onRestore }: { workflow: OpenWorkflow; onRestore?: (definition: Definition) => void }) {
  const { api, navigate } = useProjects();
  const t = useTexts();
  const word = useFailureText();
  const formatDate = useDates();
  const [shown, setShown] = useState<"runs" | "versions">("runs");
  const { value, error, reload } = useLoaded(
    useCallback(
      async () => ({ runs: await api.listRuns(workflow.id), versions: await api.listVersions(workflow.id) }),
      [api, workflow.id],
    ),
  );
  useNews(reload);
  const local = useLocalRuns(workflow.id);
  const runs = joined(local, value?.runs ?? []);
  const { failure, run } = useAction();
  const problem = failure ?? error;
  return (
    <div className="p-stack">
      <Segment
        label={t("flow.history")}
        options={[
          { value: "runs", label: t("flow.runs") },
          { value: "versions", label: t("flow.versions") },
        ]}
        value={shown}
        onChange={setShown}
      />
      {problem && <Notice kind="danger" title={word(problem)} />}
      {shown === "runs" && value && runs.length === 0 && <p className="p-muted">{t("runs.none")}</p>}
      {shown === "runs" && (
        <EntryList aria-label={t("flow.runs")}>
          {runs.map(({ id, started_at, state, runner, user, workflow_version }) => (
            <Entry
              key={id}
              title={formatDate(started_at)}
              badges={<RunStateBadge run={{ state, runner }} asks={false} />}
              description={[user, runner?.scheduled && t("schedules.started"), t("flow.version", { version: workflow_version })].filter(Boolean).join(" · ")}
              actions={
                <Button
                  small
                  aria-label={t("runs.openNamed", { date: formatDate(started_at) })}
                  onClick={() => navigate(`/workflows/${workflow.id}/runs/${id}`)}
                >
                  {t("runs.open")}
                </Button>
              }
            />
          ))}
        </EntryList>
      )}
      {shown === "versions" && (
        <EntryList aria-label={t("flow.versions")}>
          {value?.versions.map(({ version, author, created_at }) => (
            <Entry
              key={version}
              title={t("flow.version", { version })}
              badges={version === workflow.version && <Badge outline>{t("flow.current")}</Badge>}
              description={[author, formatDate(created_at)].filter(Boolean).join(" · ")}
              actions={
                onRestore &&
                version !== workflow.version && (
                  <Button
                    small
                    aria-label={`${t("flow.restore")}: ${t("flow.version", { version })}`}
                    onClick={() => void run(async () => onRestore(await api.getVersion(workflow.id, version)))}
                  >
                    {t("flow.restore")}
                  </Button>
                )
              }
            />
          ))}
        </EntryList>
      )}
    </div>
  );
}

function OneRun({ id, page }: { id: string; page: Page }) {
  const { workflow, all } = page;
  const { api, me, navigate, workflows: tool } = useProjects();
  const t = useTexts();
  const word = useFailureText();
  const local = useLocalRuns(workflow.id).find((run) => run.id === id) ?? null;
  const saved = useLoaded(useCallback(() => api.getRun(id), [api, id]));
  useNews(saved.reload);
  const run = local ?? saved.value;
  const { reload } = saved;
  const isOwn = run?.user_id === me.id;
  // Only they get the questions, and a lead has to be asked for only when it is the run of somebody else.
  const isOnRunner = !local && !!run?.runner && !isRunOver(run.state);
  const asked = useQuestions(isOnRunner && isOwn);
  const { reload: reloadQuestions } = asked;
  const questions = isOnRunner && isOwn ? (asked.value ?? []).filter(({ run_id }) => run_id === id) : null;
  const leads = useLoaded(
    useCallback(
      async () => isOnRunner && !isOwn && (await api.getProject(workflow.project.id)).manage,
      [api, workflow.project.id, isOnRunner, isOwn],
    ),
  );
  const refresh = useCallback(() => {
    reload();
    reloadQuestions();
  }, [reload, reloadQuestions]);
  const controlOf = useRunnerControl(refresh);
  const control = local ? tool : run ? controlOf(run, leads.value ?? false) : undefined;
  const version = run?.workflow_version;
  const drawn = useLoaded(
    useCallback(
      async () => (version === undefined ? null : await api.getVersion(workflow.id, version)),
      [api, workflow.id, version],
    ),
  );
  const [asking, setAsking] = useState<"cancel" | "delete" | null>(null);
  const [busy, setBusy] = useState(false);
  const { failure, run: act } = useAction();
  const back = `/workflows/${workflow.id}`;
  const perform = async (action: () => Promise<unknown>) => {
    setAsking(null);
    setBusy(true);
    await act(action);
    setBusy(false);
  };
  // The server does not know a run that started on this computer and is not sent yet.
  const problem = failure ?? (local ? null : saved.error) ?? drawn.error;
  const problemWords = (problem: ApiFailure) =>
    problem === saved.error && problem.code === "not_found"
      ? t("runs.gone")
      : problem.code === "internal"
        ? problem.message
        : word(problem);
  const canDelete = run && isRunOver(run.state) && workflow.work && run.user_id === me.id;

  return (
    <div className="p-page">
      <Head page={page} name={workflow.name}>
        {run && (
          <>
            <RunStateBadge run={run} asks={!!local?.asks?.length || !!questions?.some(isOfAgent)} />
            {drawn.value && (
              <Badge outline>{t("runs.roundOf", { round: roundOf(run), max: drawn.value.max_rounds })}</Badge>
            )}
            <Badge outline>{t("flow.version", { version: run.workflow_version })}</Badge>
          </>
        )}
        <div className="p-row p-board-actions p-flow-actions">
          <Button small onClick={() => navigate(back)}>
            {t("runs.back")}
          </Button>
          {control && run && !isRunOver(run.state) && (
            <>
              {run.state === "running" ? (
                control.pause && (
                  <Button small disabled={busy} onClick={() => void perform(() => control.pause!(id))}>
                    {t("runs.pause")}
                  </Button>
                )
              ) : (
                run.state !== "waiting" &&
                control.resume && (
                  <Button
                    small
                    variant="primary"
                    purpose="start"
                    disabled={busy}
                    onClick={() => void perform(() => control.resume!(id))}
                  >
                    {t("runs.resume")}
                  </Button>
                )
              )}
              <Button small variant="ghost" purpose="remove" disabled={busy} onClick={() => setAsking("cancel")}>
                {t("runs.cancel")}
              </Button>
            </>
          )}
          {canDelete && (
            <Button small variant="ghost" purpose="remove" disabled={busy} onClick={() => setAsking("delete")}>
              {t("runs.delete")}
            </Button>
          )}
        </div>
      </Head>
      {problem && <Notice kind="danger" title={problemWords(problem)} />}
      {asking === "cancel" && control?.cancel && (
        <Question
          title={t("runs.cancelQuestion")}
          note={t("runs.cancelNote")}
          yes={t("runs.cancel")}
          onYes={() => void perform(() => control.cancel!(id))}
          onNo={() => setAsking(null)}
        />
      )}
      {asking === "delete" && (
        <Question
          title={t("runs.deleteQuestion")}
          note={t("runs.deleteNote")}
          yes={t("runs.delete")}
          onYes={() =>
            void perform(async () => {
              await api.deleteRun(id);
              navigate(back);
            })
          }
          onNo={() => setAsking(null)}
        />
      )}
      {run && drawn.value && (
        <RunView
          run={run}
          local={local}
          questions={questions}
          onAnswered={refresh}
          definition={drawn.value}
          named={{ agents: all.agents, workflows: all.workflows }}
          label={workflow.name}
        />
      )}
    </div>
  );
}
