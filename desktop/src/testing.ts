// The app's settings for tests of the frontend: a small stand-in for the Rust
// side, which has its own tests (src-tauri/src/settings.rs).
import { vi } from "vitest";
import * as api from "./api";
import { DEFAULTS } from "./settings";

const toggle = (list: string[], entry: string, on: boolean) => [
  ...list.filter((other) => other !== entry),
  ...(on ? [entry] : []),
];

/** Needs `loadSettings`, `changeSettings`, `listBoards` and `watchRuns` of `./api` to be mocks. */
export function startWith(start: Partial<api.Settings> = {}) {
  let settings: api.Settings = {
    ...DEFAULTS,
    openProjects: start.project ? [start.project] : [],
    ...start,
  };
  vi.mocked(api.listBoards).mockResolvedValue({ boards: [], problems: [] });
  // A test with runs has set its own.
  if (!vi.mocked(api.watchRuns).getMockImplementation()) vi.mocked(api.watchRuns).mockResolvedValue();
  // The settings ask for it; a test with models has set its own.
  if (vi.isMockFunction(api.loadLibrary) && !vi.mocked(api.loadLibrary).getMockImplementation()) {
    vi.mocked(api.loadLibrary).mockResolvedValue({ path: "", sources: [], error: null });
  }
  vi.mocked(api.loadSettings).mockImplementation(async () => ({
    path: "/gui.json",
    settings,
    error: null,
  }));
  vi.mocked(api.changeSettings).mockImplementation(async (change) => {
    const { favoriteModels, hiddenModels, openProjects, projects, setupSkipped } = settings;
    const assigned = (path: string, project: api.ServerProject | null) => {
      const { [path]: _, ...rest } = settings.workspaceProjects;
      const isSame = settings.workspaceProjects[path]?.project === project?.project;
      const { [path]: own = [], ...boards } = settings.workspaceBoards;
      return {
        workspaceProjects: project ? { ...rest, [path]: project } : rest,
        workspaceBoards: isSame && own.length > 0 ? { ...boards, [path]: own } : boards,
      };
    };
    const onBoard = (path: string, project: api.ServerProject, board: api.ServerBoard, on: boolean) => {
      const next = on ? assigned(path, project) : settings;
      const { [path]: own = [], ...rest } = next.workspaceBoards;
      const boards = [...own.filter((other) => other.board !== board.board), ...(on ? [board] : [])];
      return { ...next, workspaceBoards: boards.length > 0 ? { ...rest, [path]: boards } : rest };
    };
    const withFolders = (path: string, folders: string[]) => {
      const { [path]: _, ...rest } = settings.workspaceFolders;
      return { workspaceFolders: folders.length > 0 ? { ...rest, [path]: folders } : rest };
    };
    const without = (path: string) => openProjects.filter((other) => other !== path);
    const next: Partial<api.Settings> =
      change.kind === "theme"
        ? { theme: change.theme }
        : change.kind === "language"
          ? { language: change.language }
        : change.kind === "openProject"
          ? {
              project: change.path,
              projects: toggle(projects, change.path, true),
              openProjects: openProjects.includes(change.path) ? openProjects : [...openProjects, change.path],
            }
          : change.kind === "closeProject"
            ? { project: without(change.path).at(-1) ?? null, openProjects: without(change.path) }
          : change.kind === "forgetProject"
            ? { projects: toggle(projects, change.path, false), ...assigned(change.path, null), ...withFolders(change.path, []) }
          : change.kind === "assignProject"
            ? assigned(change.path, change.project)
            : change.kind === "assignBoard"
              ? onBoard(change.path, change.project, change.board, change.on)
            : change.kind === "workspaceFolder"
              ? withFolders(change.path, toggle(settings.workspaceFolders[change.path] ?? [], change.folder, change.on))
            : change.kind === "quitOnClose"
              ? { quitOnClose: change.on }
            : change.kind === "skipSetup"
              ? { setupSkipped: toggle(setupSkipped, change.path, change.on) }
              : change.kind === "collapseSidePanel"
                ? { sidePanelCollapsed: change.on }
              : change.kind === "collapseTaskList"
                ? { taskListCollapsed: change.on }
                : change.kind === "favoriteModel"
                  ? { favoriteModels: toggle(favoriteModels, change.model, change.on) }
                  : change.kind === "server"
                    ? { server: change.url }
                  : change.kind === "removeServer"
                    ? {
                        server: settings.server === change.url ? null : settings.server,
                        workspaceProjects: Object.fromEntries(
                          Object.entries(settings.workspaceProjects).filter(([, { server }]) => server !== change.url),
                        ),
                      }
                    : { hiddenModels: toggle(hiddenModels, change.model, change.on) };
    settings = { ...settings, ...next };
    return settings;
  });
}
