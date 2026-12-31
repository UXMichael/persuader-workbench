import { Badge, Button, Drawer, Entry, EntryList, Notice } from "@uxmichael/glut";
import { useCallback, useState } from "react";
import { useProjects } from "../context.tsx";
import { useAction, useFailureText } from "../hooks.ts";
import { MARKS } from "../kinds.tsx";
import { useLocalRuns } from "../parts/flow.tsx";
import { RunList } from "../parts/RunList.tsx";
import { useTexts } from "../texts.ts";
import { useLastRuns, useWorkflows, type WorkflowOfProject } from "../work.ts";
import { isRunOver, problemsOf, type OpenWorkflow } from "../workflows.ts";

/** So many of the last runs are shown. */
const LAST = 10;

/**
 * Starts the workflows of all projects and shows their last runs. The application puts a title around it, and the runs
 * that go on at the moment, which it knows without a server: `RunList`.
 */
export function RunsPage() {
  const { api, navigate, workflows: tool } = useProjects();
  const t = useTexts();
  const word = useFailureText();
  const { value, error } = useWorkflows();
  const [starting, setStarting] = useState<OpenWorkflow | null>(null);
  const { failure, run } = useAction();
  const problem = failure ?? error;
  return (
    <div className="p-stack">
      {problem && <Notice kind="danger" title={word(problem)} />}
      {!value && !error && <p className="p-muted" role="status">{t("loading")}</p>}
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
          <section className="p-stack p-stack--close">
            <h3 className="p-title">{t("overview.start")}</h3>
            <EntryList aria-label={t("overview.start")}>
              {value.map(({ workflow, project, work }) => {
                const { id, name, definition, description } = workflow;
                const gaps = problemsOf(definition).length;
                const canStart = work && gaps === 0 && tool !== undefined;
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
                            onClick={() => void run(async () => setStarting(await api.getWorkflow(id)))}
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
          <LastRuns workflows={value} />
        </>
      )}
      {starting && tool && (
        <Drawer
          key={starting.id}
          className="p-side"
          title={t("flow.startTitle", { name: starting.name })}
          meta={starting.project.name}
          onClose={() => setStarting(null)}
        >
          <tool.StartForm workflow={starting} onStarted={() => setStarting(null)} />
        </Drawer>
      )}
    </div>
  );
}

function LastRuns({ workflows }: { workflows: WorkflowOfProject[] }) {
  const { navigate } = useProjects();
  const t = useTexts();
  const word = useFailureText();
  const local = useLocalRuns(null);
  const { value, error } = useLastRuns(workflows, local.filter(({ state }) => isRunOver(state)).length);
  const byId = new Map(workflows.map((entry) => [entry.workflow.id, entry]));
  // Those of this computer that go on are shown by the application.
  const known = new Map(local.map((run) => [run.id, run]));
  const runs = [
    ...local.filter(({ state }) => isRunOver(state)),
    ...(value ?? []).filter(({ id }) => !known.has(id)),
  ]
    .filter(({ workflow_id }) => byId.has(workflow_id))
    .sort((one, other) => other.started_at.localeCompare(one.started_at))
    .slice(0, LAST);
  const open = useCallback((workflow: string, run: string) => navigate(`/workflows/${workflow}/runs/${run}`), [navigate]);
  return (
    <section className="p-stack p-stack--close">
      <h3 className="p-title">{t("overview.last")}</h3>
      {error && <Notice kind="danger" title={word(error)} />}
      {!value && !error && <p className="p-muted" role="status">{t("loading")}</p>}
      {value && runs.length === 0 && <p className="p-muted">{t("runs.none")}</p>}
      <RunList
        label={t("overview.last")}
        runs={runs.map((run) => {
          const { workflow, project } = byId.get(run.workflow_id)!;
          return { run, name: workflow.name, place: project.name, onOpen: () => open(workflow.id, run.id) };
        })}
      />
    </section>
  );
}
