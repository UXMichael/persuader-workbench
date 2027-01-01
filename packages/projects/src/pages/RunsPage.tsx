import { Badge, Button, Drawer, Entry, EntryList, Notice } from "@uxmichael/glut";
import { useState, type ReactNode } from "react";
import { useProjects } from "../context.tsx";
import { useAction, useFailureText } from "../hooks.ts";
import { MARKS } from "../kinds.tsx";
import { useLocalRuns, useRunnerControl } from "../parts/flow.tsx";
import { QuestionList } from "../parts/Questions.tsx";
import { RunList } from "../parts/RunList.tsx";
import { ScheduleList } from "../parts/Schedules.tsx";
import { StartRun, useCanStart } from "../parts/StartRun.tsx";
import { useTexts } from "../texts.ts";
import { useLastRuns, useQuestions, useWorkflows, type WorkflowOfProject } from "../work.ts";
import { isOfAgent, isRunOver, problemsOf, type OpenWorkflow, type ProjectWorkflows, type Run, type RunQuestion } from "../workflows.ts";

/** So many of the last runs are shown. */
const LAST = 10;

/**
 * Starts the workflows of all projects, shows what their runs on the server ask the user, and which run there or did so
 * last. The application puts a title around it, and the runs on this computer, which it knows without a server: `RunList`.
 */
export function RunsPage() {
  const { api, navigate } = useProjects();
  const hasStart = useCanStart();
  const t = useTexts();
  const word = useFailureText();
  const { value, error, reload } = useWorkflows();
  const [starting, setStarting] = useState<{ workflow: OpenWorkflow; all: ProjectWorkflows } | null>(null);
  // Counts the runs that were started here, so that the list has them at once.
  const [started, setStarted] = useState(0);
  const { failure, run } = useAction();
  const questions = useQuestions();
  const problem = failure ?? error;
  const schedules = (value ?? []).flatMap(({ workflow, project, work, manage, all }) =>
    (all.schedules ?? [])
      .filter(({ workflow_id }) => workflow_id === workflow.id)
      .map((schedule) => ({
        schedule,
        name: workflow.name,
        place: project.name,
        version: workflow.version,
        work,
        manage,
        onOpen: () => navigate(`/workflows/${workflow.id}`),
      })),
  );
  return (
    <div className="p-stack">
      {problem && <Notice kind="danger" title={word(problem)} />}
      {!value && !error && <p className="p-muted" role="status">{t("loading")}</p>}
      {questions.error && <Notice kind="danger" title={word(questions.error)} />}
      {!!questions.value?.length && (
        <section className="p-stack p-stack--close">
          <h3 className="p-title">{t("questions.title")}</h3>
          <QuestionList questions={questions.value} onAnswered={questions.reload} />
        </section>
      )}
      {value?.length === 0 && (
        <Notice kind="info" title={t("overview.none")}>
          <p>{t("overview.noneHint")}</p>
          <Button small onClick={() => navigate("/projects")}>
            {t("overview.toProjects")}
          </Button>
        </Notice>
      )}
      {!!value?.length && (
        <>
          <Runs workflows={value} started={started} questions={questions.value ?? []}>
            <section className="p-stack p-stack--close">
              <h3 className="p-title">{t("overview.start")}</h3>
              <EntryList aria-label={t("overview.start")}>
                {value.map(({ workflow, project, work, all }) => {
                  const { id, name, definition, description } = workflow;
                  const gaps = problemsOf(definition).length;
                  const canStart = work && gaps === 0 && hasStart(all);
                  return (
                    <Entry
                      key={id}
                      kind={MARKS.workflow}
                      title={name}
                      meta={project.name}
                      badges={gaps > 0 && <Badge state="incomplete">{t("flow.gaps", { count: gaps })}</Badge>}
                      description={description || t("flow.steps", { count: definition.steps.length })}
                      actions={
                        <>
                          <Button
                            small
                            aria-label={t("overview.openNamed", { name, project: project.name })}
                            onClick={() => navigate(`/workflows/${id}`)}
                          >
                            {t("runs.open")}
                          </Button>
                          {canStart && (
                            <Button
                              small
                              purpose="start"
                              aria-label={t("overview.startNamed", { name, project: project.name })}
                              onClick={() => void run(async () => setStarting({ workflow: await api.getWorkflow(id), all }))}
                            >
                              {t("flow.startRun")}
                            </Button>
                          )}
                        </>
                      }
                    />
                  );
                })}
              </EntryList>
            </section>
            {schedules.length > 0 && (
              <section className="p-stack p-stack--close">
                <h3 className="p-title">{t("schedules.title")}</h3>
                <ScheduleList schedules={schedules} onChanged={reload} />
              </section>
            )}
          </Runs>
        </>
      )}
      {starting && (
        <Drawer
          key={starting.workflow.id}
          className="p-side"
          title={t("flow.startTitle", { name: starting.workflow.name })}
          meta={starting.workflow.project.name}
          onClose={() => setStarting(null)}
        >
          <StartRun
            {...starting}
            onStarted={() => {
              setStarting(null);
              setStarted((count) => count + 1);
            }}
          />
        </Drawer>
      )}
    </div>
  );
}

/** The runs on the server that go on above `children`, the last ones below. */
function Runs(props: {
  workflows: WorkflowOfProject[];
  started: number;
  questions: readonly RunQuestion[];
  children: ReactNode;
}) {
  const { workflows, started, questions, children } = props;
  const { navigate } = useProjects();
  const t = useTexts();
  const word = useFailureText();
  const local = useLocalRuns(null);
  const over = local.filter(({ state }) => isRunOver(state));
  const { value, error, reload } = useLastRuns(workflows, over.length + started);
  const controlOf = useRunnerControl(reload);
  const byId = new Map(workflows.map((entry) => [entry.workflow.id, entry]));
  // Those of this computer that go on are shown by the application.
  const known = new Set(local.map(({ id }) => id));
  const saved = (value ?? []).filter(({ id }) => !known.has(id));
  const isOnServer = ({ runner, state }: Run) => !!runner && !isRunOver(state);
  const list = (runs: Run[]) =>
    runs
      .filter(({ workflow_id }) => byId.has(workflow_id))
      .sort((one, other) => other.started_at.localeCompare(one.started_at))
      .map((run) => {
        const { workflow, project, manage } = byId.get(run.workflow_id)!;
        const { name } = workflow;
        const onOpen = () => navigate(`/workflows/${workflow.id}/runs/${run.id}`);
        const asks = questions.filter((question) => isOfAgent(question) && question.run_id === run.id);
        return { run: { asks: asks.map(({ step }) => step), ...run }, name, place: project.name, control: controlOf(run, manage), onOpen };
      });
  const open = list(saved.filter(isOnServer));
  const last = list([...over, ...saved.filter((run) => !isOnServer(run))]).slice(0, LAST);
  const hasRunners = workflows.some(({ all }) => !!all.runners?.length);
  return (
    <>
      {error && <Notice kind="danger" title={word(error)} />}
      {(hasRunners || open.length > 0) && (
        <section className="p-stack p-stack--close">
          <h3 className="p-title">{t("overview.server")}</h3>
          {value && open.length === 0 && <p className="p-muted">{t("overview.serverNone")}</p>}
          <RunList label={t("overview.server")} runs={open} />
        </section>
      )}
      {children}
      <section className="p-stack p-stack--close">
        <h3 className="p-title">{t("overview.last")}</h3>
        {!value && !error && <p className="p-muted" role="status">{t("loading")}</p>}
        {value && last.length === 0 && <p className="p-muted">{t("runs.none")}</p>}
        <RunList label={t("overview.last")} runs={last} />
      </section>
    </>
  );
}
