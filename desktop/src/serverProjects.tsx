// What connects the workspaces of this computer with the projects of a persuader-server: a workspace can belong to one
// project, a project can have several workspaces. Only this computer knows that (`workspaceProjects` in gui.json).
import { Badge, Button, Entry, EntryList, Field, Notice, Panel, Select, TextLink, Typeahead } from "@uxmichael/glut";
import { createApi, createCall, useLoaded, type Loaded, type Project } from "@uxmichael/persuader-projects";
import { useCallback, useState } from "react";
import { chooseFolder, requestServer, type ServerProject } from "./api";
import { useTexts } from "./i18n";
import { LOOKS } from "./kinds";
import { useSettings } from "./settings";
import { folderName } from "./tasks";

/** The projects that the user sees on the chosen server; null without a server and until it has answered. */
export function useServerProjects(): Loaded<Project[] | null> {
  const { server } = useSettings().settings;
  return useLoaded(
    useCallback(
      async () =>
        server === null
          ? null
          : createApi(createCall((method, path, body) => requestServer(server, method, path, body))).listProjects(),
      [server],
    ),
  );
}

export interface WorkspaceProjectProps {
  /** The folder. */
  workspace: string;
  projects: Loaded<Project[] | null>;
  /** Shows the pages of the server at an address. */
  onServer: (path: string) => void;
}

/** The project of a workspace, and the way to change it. */
export function WorkspaceProject({ workspace, projects, onServer }: WorkspaceProjectProps) {
  const t = useTexts();
  const { settings } = useSettings();
  const [choosing, setChoosing] = useState(false);
  const own = settings.workspaceProjects[workspace];
  const name = folderName(workspace);

  if (choosing) {
    return (
      <ChooseProject workspace={workspace} projects={projects} onServer={onServer} onDone={() => setChoosing(false)} />
    );
  }
  const here = own !== undefined && own.server === settings.server;
  const found = here ? projects.value?.find(({ id }) => id === own.project) : undefined;
  // It may have a new name since.
  const shown = found?.name ?? own?.name ?? "";
  return (
    <div className="row workspace-project">
      <span className="origin">{t("workspaces:project.label")}</span>
      {!own ? (
        <span className="origin">{t("workspaces:project.none")}</span>
      ) : found ? (
        <TextLink
          accent={LOOKS.project.accent}
          icon={LOOKS.project.icon}
          aria-label={t("workspaces:project.open", { name: shown })}
          onClick={() => onServer(`/projects/${found.id}`)}
        >
          {found.parent ? t("workspaces:project.in", { project: shown, parent: found.parent.name }) : shown}
        </TextLink>
      ) : (
        <strong>{shown}</strong>
      )}
      {own && !here && <Badge outline>{t("workspaces:project.elsewhere", { host: new URL(own.server).host })}</Badge>}
      {here && projects.value && !found && <Badge state="incomplete">{t("workspaces:project.gone")}</Badge>}
      <Button
        small
        variant="ghost"
        aria-label={t(own ? "workspaces:project.changeNamed" : "workspaces:project.assignNamed", { name })}
        onClick={() => {
          projects.reload();
          setChoosing(true);
        }}
      >
        {t(own ? "workspaces:project.change" : "workspaces:project.assign")}
      </Button>
    </div>
  );
}

function ChooseProject(props: WorkspaceProjectProps & { onDone: () => void }) {
  const { workspace, projects, onServer, onDone } = props;
  const t = useTexts();
  const { settings, change } = useSettings();
  const { server } = settings;
  const own = settings.workspaceProjects[workspace];
  const [chosen, setChosen] = useState(own?.server === server ? own?.project : undefined);
  const project = projects.value?.find(({ id }) => id === chosen);
  const assign = async (project: ServerProject | null) => {
    await change({ kind: "assignProject", path: workspace, project });
    onDone();
  };
  const problem = server === null ? t("workspaces:project.noServer") : projects.error?.message;

  return (
    <form
      className="workspace-project-form"
      aria-label={t("workspaces:project.title", { name: folderName(workspace) })}
      onSubmit={(event) => {
        event.preventDefault();
        if (server !== null && project) void assign({ server, project: project.id, name: project.name });
      }}
    >
      {problem !== undefined ? (
        <Notice kind="info" title={server === null ? problem : t("workspaces:project.unreachable")}>
          {server !== null && <p>{problem}</p>}
          <Button small onClick={() => onServer("/projects")}>
            {t("workspaces:project.connect")}
          </Button>
        </Notice>
      ) : (
        <Field
          label={t("workspaces:project.choose")}
          hint={projects.value?.length === 0 ? t("workspaces:project.empty") : t("workspaces:project.hint")}
        >
          {(control) => (
            <Typeahead
              id={control.id}
              describedBy={control["aria-describedby"]}
              options={(projects.value ?? []).map(({ id, name, parent }) => ({
                value: id,
                label: name,
                detail: parent?.name,
              }))}
              value={chosen ?? ""}
              text={project ? undefined : ""}
              onChange={setChosen}
            />
          )}
        </Field>
      )}
      <div className="row">
        {problem === undefined && (
          <Button small type="submit" variant="primary" disabled={!project}>
            {t("workspaces:project.submit")}
          </Button>
        )}
        {own && (
          <Button small purpose="remove" onClick={() => void assign(null)}>
            {t("workspaces:project.release")}
          </Button>
        )}
        <Button small variant="ghost" onClick={onDone}>
          {t("cancel")}
        </Button>
      </div>
    </form>
  );
}

export interface WorkspaceActions {
  /** Brings a workspace to the front. */
  onOpenWorkspace: (path: string) => void;
  /** Opens a folder as a workspace without leaving the page. */
  onAddWorkspace: (path: string) => Promise<void>;
}

/** On the page of a project on the server: its workspaces on this computer. */
export function LocalWorkspaces({ project, onOpenWorkspace, onAddWorkspace }: WorkspaceActions & { project: ServerProject }) {
  const t = useTexts();
  const { settings, change } = useSettings();
  const { projects, workspaceProjects } = settings;
  const own = Object.entries(workspaceProjects)
    .filter(([, other]) => other.server === project.server && other.project === project.project)
    .map(([path]) => path);
  const free = projects.filter((path) => workspaceProjects[path] === undefined);
  const assign = (path: string, project: ServerProject | null) => change({ kind: "assignProject", path, project });

  const add = async (value: string) => {
    const path = value === "" ? await chooseFolder() : value;
    if (!path) return;
    if (!projects.includes(path)) await onAddWorkspace(path);
    await assign(path, project);
  };
  return (
    <Panel
      small
      kind={LOOKS.workspace}
      title={t("workspaces:local.title")}
      actions={
        <Select
          aria-label={t("workspaces:local.choose")}
          value="choose"
          onChange={({ target }) => void add(target.value)}
        >
          <option value="choose" disabled hidden>
            {t("workspaces:local.choose")}
          </option>
          {free.map((path) => (
            <option key={path} value={path} title={path}>
              {folderName(path)}
            </option>
          ))}
          <option value="">{t("workspaces:local.other")}</option>
        </Select>
      }
    >
      {own.length === 0 && <p className="origin">{t("workspaces:local.none")}</p>}
      <EntryList aria-label={t("workspaces:local.title")}>
        {own.map((path) => {
          const name = folderName(path);
          return (
            <Entry
              key={path}
              title={name}
              meta={path}
              actions={
                <>
                  <Button small aria-label={t("openNamed", { name })} onClick={() => onOpenWorkspace(path)}>
                    {t("open")}
                  </Button>
                  <Button
                    small
                    variant="ghost"
                    purpose="remove"
                    aria-label={t("workspaces:local.releaseNamed", { name })}
                    onClick={() => void assign(path, null)}
                  >
                    {t("workspaces:project.release")}
                  </Button>
                </>
              }
            />
          );
        })}
      </EntryList>
    </Panel>
  );
}
