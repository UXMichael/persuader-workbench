// The workspaces: the folders on this computer that the app knows, with the project on the persuader-server that each
// belongs to and its Kanban boards. A board belongs to one workspace: its AI Team works in it, with its config.
// The code and `gui.json` call a workspace `project`, as persuader does.
import { Badge, Button, Entry, EntryList, Panel, PlusIcon, ShareBar, SummaryCard, SummaryGrid } from "@uxmichael/glut";
import { LANE_TONES } from "@uxmichael/persuader-projects";
import { useEffect, useState } from "react";
import { chooseFolder, LANES, listBoards, type Board } from "./api";
import { statusOf, teamName } from "./BoardsView";
import type { Boards, ProjectBoards } from "./boards";
import { useTexts } from "./i18n";
import { LOOKS } from "./kinds";
import { useServerProjects, WorkspaceBoards, WorkspaceProject } from "./serverProjects";
import { useSettings } from "./settings";
import { folderName, type Report } from "./tasks";
import { WorkspaceFolders } from "./workspaceFolders";

export function WorkspacesView(props: {
  /** The open ones; `project` is in front. */
  projects: string[];
  project: string | null;
  boards: Boards;
  reportOf: (project: string, board: string) => Report;
  onAdd: (project: string) => void;
  /** Brings a project to the front. */
  onShow: (project: string) => void;
  onClose: (project: string) => void;
  onRemove: (project: string) => void;
  onBoard: (project: string, board: string) => void;
  onNewBoard: (project: string) => void;
  /** Shows the pages of the server at an address. */
  onServer: (path: string) => void;
}) {
  const t = useTexts();
  const { projects, project, boards, reportOf, onAdd, onShow, onClose, onRemove, onBoard, onNewBoard, onServer } = props;
  const serverProjects = useServerProjects();
  const { settings } = useSettings();
  const closed = settings.projects.filter((path) => !projects.includes(path));
  const boardsOfClosed = useClosed(closed);

  const cardOf = (path: string, isOpen: boolean, board: Board) => {
    const status = statusOf(board, reportOf(path, board.id));
    const count = (lane: (typeof LANES)[number]) => board.items.filter((item) => item.lane === lane).length;
    return (
      <SummaryCard
        key={board.id}
        kind={LOOKS.board}
        title={board.name}
        // Nobody works in a closed project.
        badge={isOpen && <Badge state={status.state}>{status.label}</Badge>}
        detail={board.team === null ? t("boards:team.none") : `${t("boards:team.label")}: ${teamName(board.team)}`}
        figures={LANES.map((lane) => ({ label: t(`boards:lane.${lane}`), value: count(lane) }))}
        onOpen={() => onBoard(path, board.id)}
      >
        <ShareBar
          parts={LANES.map((lane) => ({ label: t(`boards:lane.${lane}`), value: count(lane), tone: LANE_TONES[lane] }))}
        />
      </SummaryCard>
    );
  };

  const entryOf = (path: string, isOpen: boolean) => {
    const name = folderName(path);
    const found = isOpen ? boards.known[path] : boardsOfClosed[path];
    return (
      <Entry
        key={path}
        kind={LOOKS.workspace}
        title={name}
        meta={path}
        badges={
          path === project ? (
            <Badge tone="brand">{t("workspaces:front")}</Badge>
          ) : isOpen ? (
            <Badge tone="ok">{t("workspaces:opened")}</Badge>
          ) : (
            <Badge>{t("workspaces:closed")}</Badge>
          )
        }
        description={
          found && found.problems.length > 0
            ? `${t("workspaces:unreadable")}: ${found.problems.join(" ")}`
            : found?.boards.length === 0 && t("workspaces:noBoards")
        }
        actions={
          <>
            <Button small purpose="start" icon={<PlusIcon />} aria-label={t("workspaces:newBoardNamed", { name })} onClick={() => onNewBoard(path)}>
              {t("workspaces:newBoard")}
            </Button>
            <Button
              small
              aria-label={isOpen ? t("workspaces:showNamed", { name }) : t("openNamed", { name })}
              onClick={() => onShow(path)}
            >
              {isOpen ? t("workspaces:show") : t("open")}
            </Button>
            {isOpen && (
              <Button small variant="ghost" aria-label={t("workspaces:closeNamed", { name })} onClick={() => onClose(path)}>
                {t("close")}
              </Button>
            )}
            <Button
              small
              variant="ghost"
              purpose="remove"
              title={t("workspaces:removeHint")}
              aria-label={t("removeNamed", { name })}
              onClick={() => onRemove(path)}
            >
              {t("remove")}
            </Button>
          </>
        }
      >
        <WorkspaceProject workspace={path} projects={serverProjects} onServer={onServer} />
        <WorkspaceBoards workspace={path} projects={serverProjects} onServer={onServer} />
        <WorkspaceFolders workspace={path} />
        {found && found.boards.length > 0 && (
          <SummaryGrid aria-label={t("app:nav.boards")}>
            {found.boards.map((board) => cardOf(path, isOpen, board))}
          </SummaryGrid>
        )}
      </Entry>
    );
  };

  const isEmpty = projects.length + closed.length === 0;
  const add = (
    <Button
      variant="primary"
      purpose="start"
      // The one thing to do on the empty page.
      size={isEmpty ? "xl" : undefined}
      icon={<PlusIcon />}
      onClick={async () => {
        const chosen = await chooseFolder();
        if (chosen) onAdd(chosen);
      }}
    >
      {t("workspaces:add")}
    </Button>
  );

  return (
    <main className="workspaces">
      <Panel
        kind={LOOKS.workspace}
        title={t("workspaces:title")}
        subtitle={t("workspaces:subtitle")}
        actions={!isEmpty && add}
      >
        {isEmpty ? (
          <div className="workspaces-empty">
            <p className="origin">{t("workspaces:empty")}</p>
            {add}
          </div>
        ) : (
          <EntryList cards>
            {projects.map((path) => entryOf(path, true))}
            {closed.map((path) => entryOf(path, false))}
          </EntryList>
        )}
      </Panel>
    </main>
  );
}

/** The boards of closed projects. Nobody works on them, so they are read only once. */
function useClosed(projects: string[]): Record<string, ProjectBoards> {
  const [known, setKnown] = useState<Record<string, ProjectBoards>>({});
  const list = projects.join("\n");
  useEffect(() => {
    let current = true;
    for (const path of list.split("\n").filter(Boolean)) {
      listBoards(path)
        .catch((reason): ProjectBoards => ({ boards: [], problems: [String(reason)] }))
        .then((next) => current && setKnown((known) => ({ ...known, [path]: next })));
    }
    return () => {
      current = false;
    };
  }, [list]);
  return known;
}
