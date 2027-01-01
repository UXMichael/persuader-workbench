import { Button, Field, Notice, Segment, Select, Textarea } from "@uxmichael/glut";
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

/** Whether somebody can start workflows of a project: the application, a runner, or a computer of the user. */
export const useCanStart = () => {
  const { workflows } = useProjects();
  return ({ runners, computers }: Pick<ProjectWorkflows, "runners" | "computers">) =>
    workflows !== undefined || !!runners?.length || !!computers?.length;
};

const NOWHERE = () => null;

type Place = "here" | "computer" | "server";

/**
 * Starts a run on this computer, on another one of the user or on a runner of the project, whichever there are; the
 * user chooses between them.
 */
export function StartRun({ workflow, all, onStarted }: StartRunProps) {
  const { workflows: tool } = useProjects();
  const t = useTexts();
  const here = (tool?.useComputer ?? NOWHERE)();
  const [wanted, setPlace] = useKept<Place>(`place ${workflow.id}`, "here");
  const runners = all.runners ?? [];
  const computers = (all.computers ?? []).filter(({ id }) => id !== here);
  const places: Place[] = [
    ...(tool ? (["here"] as const) : []),
    ...(computers.length > 0 ? (["computer"] as const) : []),
    ...(runners.length > 0 ? (["server"] as const) : []),
  ];
  const place = places.includes(wanted) ? wanted : places[0];
  if (place === undefined) return null;
  return (
    <div className="p-stack">
      {places.length > 1 && (
        <fieldset className="p-choices">
          <legend>{t("start.where")}</legend>
          <Segment
            label={t("start.where")}
            options={places.map((value) => ({ value, label: t(`start.${value}`) }))}
            value={place}
            onChange={setPlace}
          />
          <p className="p-muted">{t(`start.${place}Hint`)}</p>
        </fieldset>
      )}
      {place === "here" && tool ? (
        <tool.StartForm workflow={workflow} onStarted={onStarted} />
      ) : (
        <ServerForm
          key={place}
          workflow={workflow}
          all={all}
          runners={place === "computer" ? computers : runners}
          own={place === "computer"}
          onStarted={onStarted}
        />
      )}
    </div>
  );
}

/** `own`: `runners` are computers of the user, of which one is chosen. */
function ServerForm(props: StartRunProps & { runners: readonly Runner[]; own: boolean }) {
  const { workflow, all, runners, own, onStarted } = props;
  const { api } = useProjects();
  const t = useTexts();
  const word = useFailureText();
  const [task, setTask, forgetTask] = useTask(workflow.id);
  const [starting, setStarting] = useState(false);
  const { failure, run } = useAction();
  const [chosen, setChosen] = useState(runners[0]?.id);
  // It may be gone since.
  const computer = runners.find(({ id }) => id === chosen) ?? runners[0];
  const online = (own && computer ? [computer] : runners).filter((runner) => runner.online);
  const start = async () => {
    setStarting(true);
    const isStarted = await run(async () => {
      const { id } = await api.startRun(workflow.id, workflow.version, task, own ? computer?.id : undefined);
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
      {own && runners.length > 1 && (
        <Field label={t("start.which")}>
          {(control) => (
            <Select {...control} value={computer?.id} onChange={({ target }) => setChosen(target.value)}>
              {runners.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </Select>
          )}
        </Field>
      )}
      {online.length > 0 ? (
        <p className="p-muted">{t("start.ready", { names: online.map(({ name }) => name).join(", ") })}</p>
      ) : (
        <Notice kind="warn" title={own ? t("start.computerOffline", { name: computer?.name ?? "" }) : t("start.offline")}>
          {t(own ? "start.computerOfflineHint" : "start.offlineHint")}
        </Notice>
      )}
      <PlaceNotes workflow={workflow} all={all} runners={runners} own={own} />
      {failure && <Notice kind="danger" title={word(failure)} />}
      <div className="p-row">
        <Button type="submit" variant="primary" purpose="start" state={starting ? "loading" : undefined}>
          {t("flow.startRun")}
        </Button>
      </div>
    </form>
  );
}

interface PlaceNotesProps extends Pick<StartRunProps, "workflow" | "all"> {
  runners: readonly Runner[];
  own: boolean;
}

/** What the agents of a workflow can reach and change where it runs: there is more to know than on the own computer. */
export function PlaceNotes({ workflow, all, runners, own }: PlaceNotesProps) {
  const t = useTexts();
  const agents = agentsOf(workflow.id, all);
  const names = (chosen: typeof agents) => chosen.map(({ name }) => name).join(", ");
  const editing = agents.filter(({ definition }) => definition.mode === "code");
  const changing = agents.filter(({ definition }) => definition.project === "write");
  const servers = [...new Set(agents.flatMap(({ definition }) => (definition.servers ?? []).map(({ name }) => name)))];
  // Any runner of the project may take the run.
  const withoutFiles = own ? [] : runners.filter(({ repository }) => !repository);
  const repositories = [...new Set(runners.flatMap(({ repository }) => repository || []))];
  return (
    <>
      {own && editing.length > 0 && (
        <Notice kind="info" title={t("start.ownFiles")}>
          {t("start.ownFilesHint")}
        </Notice>
      )}
      {!own && editing.length > 0 && repositories.length === 0 && (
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
          {t(own ? "start.ownServersHint" : "start.serversHint")}
        </Notice>
      )}
    </>
  );
}
