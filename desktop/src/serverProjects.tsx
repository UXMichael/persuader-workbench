// What connects the workspaces of this computer with the projects of a persuader-server: a workspace can belong to one
// project and to several of its boards; projects and boards can have several workspaces. Only this computer knows that
// (`workspaceProjects` and `workspaceBoards` in gui.json).
import {
  Badge,
  Button,
  Entry,
  EntryList,
  Field,
  Notice,
  Panel,
  Select,
  TextLink,
  Typeahead,
  type KindMark,
} from "@uxmichael/glut";
import { createApi, createCall, useLoaded, type Loaded, type Project } from "@uxmichael/persuader-projects";
import { useCallback, useId, useRef, useState, type ReactNode } from "react";
import { chooseFolder, requestServer, type ServerBoard, type ServerProject } from "./api";
import { useTexts } from "./i18n";
import { LOOKS } from "./kinds";
import { useSettings } from "./settings";
import { CloseIcon, folderName } from "./tasks";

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
  const { projects, workspaceProjects, workspaceBoards } = settings;
  const own = Object.entries(workspaceProjects)
    .filter(([, other]) => other.server === project.server && other.project === project.project)
    .map(([path]) => path);
  const free = projects.filter((path) => workspaceProjects[path] === undefined);
  const assign = (path: string, project: ServerProject | null) => change({ kind: "assignProject", path, project });

  return (
    <Panel
      small
      kind={LOOKS.workspace}
      title={t("workspaces:local.title")}
      actions={
        <ChooseWorkspace free={free} onChoose={(path) => assign(path, project)} onAddWorkspace={onAddWorkspace} />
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
              description={
                workspaceBoards[path] &&
                t("workspaces:local.boards", { names: workspaceBoards[path].map(({ name }) => name).join(", ") })
              }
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

/** Chooses one of the workspaces `free` or another folder, which becomes a workspace. */
function ChooseWorkspace(props: {
  free: string[];
  onChoose: (path: string) => Promise<void>;
  onAddWorkspace: WorkspaceActions["onAddWorkspace"];
}) {
  const t = useTexts();
  const { projects } = useSettings().settings;
  const choose = async (value: string) => {
    const path = value === "" ? await chooseFolder() : value;
    if (!path) return;
    if (!projects.includes(path)) await props.onAddWorkspace(path);
    await props.onChoose(path);
  };
  return (
    <Select
      small
      aria-label={t("workspaces:local.choose")}
      value="choose"
      onChange={({ target }) => void choose(target.value)}
    >
      <option value="choose" disabled hidden>
        {t("workspaces:local.choose")}
      </option>
      {props.free.map((path) => (
        <option key={path} value={path} title={path}>
          {folderName(path)}
        </option>
      ))}
      <option value="">{t("workspaces:local.other")}</option>
    </Select>
  );
}

interface AssignedEntry {
  key: string;
  name: string;
  title?: string;
  openLabel: string;
  /** Missing when it cannot be opened now. */
  onOpen?: () => void;
  releaseLabel: string;
  onRelease: () => Promise<void>;
}

/** What is assigned, in one line: each leads to its page and can be released. `children` is the way to assign more. */
function Assigned(props: { label: string; none: string; look: KindMark; entries: AssignedEntry[]; children?: ReactNode }) {
  const { label, none, look, entries, children } = props;
  const id = useId();
  const row = useRef<HTMLDivElement>(null);
  return (
    <div ref={row} className="row assigned" tabIndex={-1}>
      <span className="origin" id={id}>
        {label}
      </span>
      {entries.length === 0 ? (
        <span className="origin">{none}</span>
      ) : (
        <ul className="assigned-list" aria-labelledby={id}>
          {entries.map(({ key, name, title, openLabel, onOpen, releaseLabel, onRelease }) => (
            <li key={key} title={title}>
              {onOpen ? (
                <TextLink accent={look.accent} icon={look.icon} aria-label={openLabel} onClick={onOpen}>
                  {name}
                </TextLink>
              ) : (
                <strong>{name}</strong>
              )}
              <Button
                small
                variant="ghost"
                purpose="remove"
                title={releaseLabel}
                aria-label={releaseLabel}
                icon={<CloseIcon />}
                onClick={async () => {
                  await onRelease();
                  // The button is gone, and the focus must not be lost with it.
                  row.current?.focus();
                }}
              />
            </li>
          ))}
        </ul>
      )}
      {children}
    </div>
  );
}

/** On the page of a board on the server: the workspaces on this computer in which its work is done. */
export function BoardWorkspaces(props: WorkspaceActions & { project: ServerProject; board: ServerBoard }) {
  const { project, board, onOpenWorkspace, onAddWorkspace } = props;
  const t = useTexts();
  const { settings, change } = useSettings();
  const { projects, workspaceProjects, workspaceBoards } = settings;
  const own = Object.entries(workspaceBoards)
    .filter(([, boards]) => boards.some((other) => other.board === board.board))
    .map(([path]) => path);
  // Those of other projects would leave them.
  const free = projects.filter((path) => {
    const other = workspaceProjects[path];
    return !own.includes(path) && (!other || (other.server === project.server && other.project === project.project));
  });
  const assign = (path: string, on: boolean) => change({ kind: "assignBoard", path, project, board, on });
  return (
    <Assigned
      label={t("workspaces:local.title")}
      none={t("workspaces:board.noWorkspace")}
      look={LOOKS.workspace}
      entries={own.map((path) => {
        const name = folderName(path);
        return {
          key: path,
          name,
          title: path,
          openLabel: t("openNamed", { name }),
          onOpen: () => onOpenWorkspace(path),
          releaseLabel: t("workspaces:board.release", { name, board: board.name }),
          onRelease: () => assign(path, false),
        };
      })}
    >
      <ChooseWorkspace free={free} onChoose={(path) => assign(path, true)} onAddWorkspace={onAddWorkspace} />
    </Assigned>
  );
}

/** The boards of its project that a workspace is for, and the way to change them. */
export function WorkspaceBoards({ workspace, projects, onServer }: WorkspaceProjectProps) {
  const t = useTexts();
  const { settings, change } = useSettings();
  const project = settings.workspaceProjects[workspace];
  if (!project) return null;
  const own = settings.workspaceBoards[workspace] ?? [];
  const name = folderName(workspace);
  // Unknown while the server has not answered, or when it is another one.
  const found =
    project.server === settings.server ? projects.value?.find(({ id }) => id === project.project)?.boards : undefined;
  const free = (found ?? []).filter(({ id }) => !own.some(({ board }) => board === id));
  const assign = (board: ServerBoard, on: boolean) =>
    change({ kind: "assignBoard", path: workspace, project, board, on });
  return (
    <Assigned
      label={t("workspaces:board.label")}
      none={t("workspaces:board.none")}
      look={LOOKS.board}
      entries={own.map((board) => {
        const current = found?.find(({ id }) => id === board.board);
        const shown = current?.name ?? board.name;
        return {
          key: board.board,
          name: shown,
          title: found && !current ? t("workspaces:project.gone") : undefined,
          openLabel: t("workspaces:board.open", { name: shown }),
          onOpen: current && (() => onServer(`/boards/${current.id}`)),
          releaseLabel: t("workspaces:board.release", { name, board: shown }),
          onRelease: () => assign(board, false),
        };
      })}
    >
      {free.length > 0 && (
        <Select
          small
          aria-label={t("workspaces:board.assignNamed", { name })}
          value="choose"
          onChange={({ target }) => {
            const board = free.find(({ id }) => id === target.value);
            if (board) void assign({ board: board.id, name: board.name }, true);
          }}
        >
          <option value="choose" disabled hidden>
            {t("workspaces:board.assign")}
          </option>
          {free.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </Select>
      )}
    </Assigned>
  );
}
