import { Button, Field, Notice, Segment, Textarea } from "@uxmichael/glut";
import { useState } from "react";
import { useProjects } from "../context.tsx";
import { useAction, useFailureText, useKept } from "../hooks.ts";
import { useTexts } from "../texts.ts";
import { agentsOf, type OpenWorkflow, type ProjectWorkflows, type Runner } from "../workflows.ts";

/** What the user has typed for the next run of a workflow. All forms that start one share it. */
export const useTask = (workflow: string) => useKept(`task ${workflow}`, "");

export interface StartRunProps {
  workflow: OpenWorkflow;
  /** Everything of its project. */
  all: ProjectWorkflows;
  onStarted: (run: string) => void;
}

/** Whether somebody can start workflows of a project: the application, or a runner. */
export const useCanStart = () => {
  const { workflows } = useProjects();
  return ({ runners }: Pick<ProjectWorkflows, "runners">) => workflows !== undefined || !!runners?.length;
};

/** Starts a run on this computer or on a runner of the project, whichever there is; the user chooses between both. */
export function StartRun({ workflow, all, onStarted }: StartRunProps) {
  const { workflows: tool } = useProjects();
  const t = useTexts();
  const [place, setPlace] = useKept<"here" | "server">(`place ${workflow.id}`, "here");
  const runners = all.runners ?? [];
  if (runners.length === 0) return tool ? <tool.StartForm workflow={workflow} onStarted={onStarted} /> : null;
  if (!tool) return <ServerForm workflow={workflow} all={all} runners={runners} onStarted={onStarted} />;
  return (
    <div className="p-stack">
      <fieldset className="p-choices">
        <legend>{t("start.where")}</legend>
        <Segment
          label={t("start.where")}
          options={[
            { value: "here", label: t("start.here") },
            { value: "server", label: t("start.server") },
          ]}
          value={place}
          onChange={setPlace}
        />
        <p className="p-muted">{t(place === "here" ? "start.hereHint" : "start.serverHint")}</p>
      </fieldset>
      {place === "here" ? (
        <tool.StartForm workflow={workflow} onStarted={onStarted} />
      ) : (
        <ServerForm workflow={workflow} all={all} runners={runners} onStarted={onStarted} />
      )}
    </div>
  );
}

function ServerForm({ workflow, all, runners, onStarted }: StartRunProps & { runners: readonly Runner[] }) {
  const { api } = useProjects();
  const t = useTexts();
  const word = useFailureText();
  const [task, setTask, forgetTask] = useTask(workflow.id);
  const [starting, setStarting] = useState(false);
  const { failure, run } = useAction();
  const agents = agentsOf(workflow.id, all);
  const names = (chosen: typeof agents) => chosen.map(({ name }) => name).join(", ");
  const editing = agents.filter(({ definition }) => definition.mode === "code");
  const changing = agents.filter(({ definition }) => definition.project === "write");
  const servers = [...new Set(agents.flatMap(({ definition }) => (definition.servers ?? []).map(({ name }) => name)))];
  const online = runners.filter((runner) => runner.online);
  // Any runner of the project may take the run.
  const withoutFiles = runners.filter(({ repository }) => !repository);
  const repositories = [...new Set(runners.flatMap(({ repository }) => repository || []))];
  const start = async () => {
    setStarting(true);
    const isStarted = await run(async () => {
      const { id } = await api.startRun(workflow.id, workflow.version, task);
      forgetTask();
      onStarted(id);
    });
    if (!isStarted) setStarting(false);
  };
  return (
    <form
      className="p-stack"
      onSubmit={(event) => {
        event.preventDefault();
        void start();
      }}
    >
      <Field label={t("start.input")} hint={t("start.inputHint")}>
        {(control) => (
          <Textarea {...control} rows={5} maxLength={20000} value={task} onChange={({ target }) => setTask(target.value)} />
        )}
      </Field>
      {online.length > 0 ? (
        <p className="p-muted">{t("start.ready", { names: online.map(({ name }) => name).join(", ") })}</p>
      ) : (
        <Notice kind="warn" title={t("start.offline")}>
          {t("start.offlineHint")}
        </Notice>
      )}
      {editing.length > 0 && repositories.length === 0 && (
        <Notice kind="warn" title={t("start.noFiles", { count: editing.length, agents: names(editing) })}>
          {t("start.noFilesHint")}
        </Notice>
      )}
      {editing.length > 0 && repositories.length > 0 && withoutFiles.length > 0 && (
        <Notice kind="warn" title={t("start.someFiles", { names: withoutFiles.map(({ name }) => name).join(", ") })}>
          {t("start.someFilesHint")}
        </Notice>
      )}
      {repositories.length > 0 && (
        <Notice kind="info" title={t("start.files", { names: repositories.join(", ") })}>
          {t("start.filesHint")}
        </Notice>
      )}
      {changing.length > 0 && (
        <Notice
          kind="info"
          title={t("start.changes", { count: changing.length, agents: names(changing), project: workflow.project.name })}
        >
          {t("start.changesHint")}
        </Notice>
      )}
      {servers.length > 0 && (
        <Notice kind="info" title={t("start.servers", { names: servers.join(", ") })}>
          {t("start.serversHint")}
        </Notice>
      )}
      {failure && <Notice kind="danger" title={word(failure)} />}
      <div className="p-row">
        <Button type="submit" variant="primary" purpose="start" state={starting ? "loading" : undefined}>
          {t("flow.startRun")}
        </Button>
      </div>
    </form>
  );
}
