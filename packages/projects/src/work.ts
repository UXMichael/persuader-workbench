// The work of the signed-in user on all boards of a server, put together from the projects they see.
import { useCallback, useEffect, useMemo, useRef } from "react";
import { ApiFailure, LANES, PRIORITIES, type Named, type OpenBoard, type Project, type ProjectTeam, type Team, type WorkItem } from "./api.ts";
import { useProjects } from "./context.tsx";
import { useLoaded, type Loaded } from "./hooks.ts";
import type { Live } from "./live.ts";
import { useNews } from "./news.ts";
import { isRunOver, type ProjectWorkflows, type Run, type RunQuestion, type Workflow } from "./workflows.ts";

export interface BoardOfProject {
  project: Named;
  board: Project["boards"][number];
}

/** A work item and the board it is on. */
export interface OwnItem extends BoardOfProject {
  item: WorkItem;
}

/** The boards of one team; without a team those that nobody is responsible for. */
export interface TeamBoards {
  team: ProjectTeam | null;
  boards: BoardOfProject[];
}

/** How often the lists ask when the server tells only the changes of boards, but not of new ones. */
const REFRESH = 60_000;
/** The server takes up to 100 boards from one connection. */
const WATCHED = 50;
/** How many boards are asked for at the same time. */
const PARALLEL = 6;

const boardsOf = (projects: Project[]): BoardOfProject[] =>
  projects.flatMap(({ id, name, boards }) => boards.map((board) => ({ project: { id, name }, board })));

/** Those without a priority stand in the middle: "won't" says that it can wait. */
const rank = ({ priority }: WorkItem) => (priority ? PRIORITIES.indexOf(priority) : 2.5);

/** What is being worked on comes first, then what waits, and what is done last; in each the most important first. */
const ORDER = ["in_progress", "review", "ready", "backlog", "done"] satisfies (typeof LANES)[number][];

export const byUrgency = (one: OwnItem, other: OwnItem) =>
  ORDER.indexOf(one.item.lane) - ORDER.indexOf(other.item.lane) ||
  rank(one.item) - rank(other.item) ||
  other.item.updated_at.localeCompare(one.item.updated_at);

/**
 * The boards on which a team works that the user is a member of. A board without a team counts when the user is in
 * a team of its project, because all of them may work on it.
 */
export function teamBoards(projects: Project[], user: string): TeamBoards[] {
  const groups = new Map<string | null, TeamBoards>();
  for (const project of projects) {
    const own = project.teams.filter(({ members }) => members.some(({ id }) => id === user));
    if (own.length === 0) continue;
    for (const entry of boardsOf([project])) {
      const id = entry.board.team_id;
      const team = own.find((team) => team.id === id) ?? null;
      // Another team works on it.
      if (id !== null && !team) continue;
      const group = groups.get(id) ?? { team, boards: [] };
      group.boards.push(entry);
      groups.set(id, group);
    }
  }
  const name = ({ team }: TeamBoards) => team?.name ?? "";
  return [...groups.values()].sort(
    (one, other) => Number(!one.team) - Number(!other.team) || name(one).localeCompare(name(other)),
  );
}

/** The projects that a team works on which the user is a member of, each once, also those without a board. */
export const teamProjects = (projects: Project[], user: string): Project[] =>
  projects.filter(({ teams }) => teams.some(({ members }) => members.some(({ id }) => id === user)));

/** Why `teamBoards` finds nothing: the teams of the user, and the projects in which these are. */
export interface MissingBoards {
  reason: "no_team" | "no_project" | "no_board" | "other_team";
  teams: Named[];
  projects: Named[];
}

export function missingBoards(projects: Project[], teams: Team[], user: string): MissingBoards {
  const isOwn = ({ members }: Pick<Team, "members">) => members.some(({ id }) => id === user);
  const own = teams.filter(isOwn);
  const joined = teamProjects(projects, user);
  const reason =
    own.length === 0
      ? "no_team"
      : joined.length === 0
        ? "no_project"
        : joined.every(({ boards }) => boards.length === 0)
          ? "no_board"
          : "other_team";
  // With boards of others only their projects are of interest.
  const told = reason === "other_team" ? joined.filter(({ boards }) => boards.length > 0) : joined;
  const named = ({ id, name }: Named) => ({ id, name });
  return { reason, teams: own.map(named), projects: told.map(named) };
}

/** Runs `load` for all entries, a few at a time, and keeps their order. */
async function inTurns<Entry, Result>(entries: Entry[], load: (entry: Entry) => Promise<Result>): Promise<Result[]> {
  const results: Result[] = [];
  let next = 0;
  const work = async () => {
    while (next < entries.length) {
      const index = next++;
      results[index] = await load(entries[index]!);
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, work));
  return results;
}

/**
 * Loads again when a board has changed, for servers that do not tell about the overview, which counts such a change,
 * too. Nothing happens while the window is hidden.
 */
function useBoardNews(boards: BoardOfProject[] | undefined, live: Live | undefined, reload: () => void) {
  const known = useRef(new Map<string, number | undefined>());
  known.current = new Map(boards?.map(({ board }) => [board.id, board.revision]));
  const watched = [...known.current.keys()].slice(0, WATCHED).join(" ");
  // Changes that were not loaded because nobody could see them.
  const missed = useRef(false);
  const load = useCallback(() => {
    missed.current = document.visibilityState !== "visible";
    if (!missed.current) reload();
  }, [reload]);
  useEffect(() => {
    const show = () => missed.current && load();
    document.addEventListener("visibilitychange", show);
    return () => document.removeEventListener("visibilitychange", show);
  }, [load]);
  useEffect(() => {
    if (!live || watched === "") return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stops = watched.split(" ").map((id) =>
      live.watch(id, (revision) => {
        if (live.tellsOverview()) return;
        const shown = known.current.get(id);
        if (revision !== null && shown !== undefined && revision <= shown) return;
        // Several boards can change at once.
        clearTimeout(timer);
        timer = setTimeout(load, 100);
      }),
    );
    return () => {
      clearTimeout(timer);
      for (const stop of stops) stop();
    };
  }, [live, watched, load]);
}

/** The boards and projects of the teams that the user is a member of. */
export function useTeamWork(): Loaded<{ teams: TeamBoards[]; projects: Project[] }> {
  const { api, me, live } = useProjects();
  const load = useCallback(async () => {
    const all = await api.listProjects();
    return { teams: teamBoards(all, me.id), projects: teamProjects(all, me.id) };
  }, [api, me.id]);
  const loaded = useLoaded(load);
  useNews(loaded.reload, REFRESH);
  useBoardNews(useMemo(() => loaded.value?.teams.flatMap(({ boards }) => boards), [loaded.value]), live, loaded.reload);
  return loaded;
}

/** The work items that are assigned to the user on all boards they see, with `done` also those in the last lane. */
export function useOwnItems(done = false): Loaded<{ items: OwnItem[]; boards: BoardOfProject[] }> {
  const { api, me, live } = useProjects();
  // A board is loaded again only when its revision has changed.
  const cache = useRef(new Map<string, OpenBoard>());
  const load = useCallback(async () => {
    const boards = boardsOf(await api.listProjects());
    const relevant = boards.filter(({ board }) => board.open > 0 || (done && board.done > 0));
    const found = await inTurns(relevant, async ({ project, board }) => {
      let open = cache.current.get(board.id);
      if (!open || board.revision === undefined || open.revision !== board.revision) {
        try {
          open = await api.getBoard(board.id);
        } catch (error) {
          // It was deleted, or the user has just lost it.
          if (error instanceof ApiFailure && error.code === "not_found") return [];
          throw error;
        }
        cache.current.set(board.id, open);
      }
      return open.items
        .filter(({ assignee_id, lane }) => assignee_id === me.id && (done || lane !== "done"))
        .map((item) => ({ item, project, board }));
    });
    return { items: found.flat().sort(byUrgency), boards };
  }, [api, me.id, done]);
  const loaded = useLoaded(load);
  useNews(loaded.reload, REFRESH);
  useBoardNews(loaded.value?.boards, live, loaded.reload);
  return loaded;
}

export interface WorkflowOfProject {
  project: Named;
  workflow: Workflow;
  /** Whether the user may change and run it. */
  work: boolean;
  /** Whether the user leads the project and may stop the runs of others. */
  manage: boolean;
  /** Everything of its project. */
  all: ProjectWorkflows;
}

/** Every project is asked for its workflows, so not at each change on a board. */
const PAUSE_WORKFLOWS = 15_000;
/** Every workflow is asked for its runs. */
const PAUSE_RUNS = 5_000;

/** Something that was deleted meanwhile, or that an older server does not have, is left out. */
async function orNone<T>(load: Promise<T[]>): Promise<T[]> {
  try {
    return await load;
  } catch (error) {
    if (error instanceof ApiFailure && error.code === "not_found") return [];
    throw error;
  }
}

/** The workflows of all projects that the user sees, by the names of the projects. */
export function useWorkflows(): Loaded<WorkflowOfProject[]> {
  const { api } = useProjects();
  const load = useCallback(async () => {
    const projects = (await api.listProjects()).sort((one, other) => one.name.localeCompare(other.name));
    const found = await inTurns(projects, ({ id, name, manage }) =>
      orNone(
        api
          .getWorkflows(id)
          .then((all) =>
            all.workflows.map((workflow) => ({ project: { id, name }, workflow, work: all.work, manage, all })),
          ),
      ),
    );
    return found.flat();
  }, [api]);
  const loaded = useLoaded(load);
  useNews(loaded.reload, REFRESH, PAUSE_WORKFLOWS);
  return loaded;
}

/** The runs that the server keeps of `workflows`, the newest first. They are read again when `ended` changes. */
export function useLastRuns(workflows: WorkflowOfProject[], ended: number): Loaded<Run[]> {
  const { api } = useProjects();
  const ids = workflows.map(({ workflow }) => workflow.id).join(" ");
  const load = useCallback(async () => {
    const found = await inTurns(ids === "" ? [] : ids.split(" "), (id) => orNone(api.listRuns(id)));
    return found.flat().sort((one, other) => other.started_at.localeCompare(one.started_at));
  }, [api, ids]);
  const loaded = useLoaded(load);
  const { reload } = loaded;
  const known = useRef(ended);
  useEffect(() => {
    if (known.current === ended) return;
    known.current = ended;
    reload();
  }, [ended, reload]);
  // Whoever watches a run on a runner wants to see it move.
  const moves = loaded.value?.some(({ runner, state }) => runner && !isRunOver(state)) ?? false;
  useNews(reload, moves ? undefined : REFRESH, moves ? PAUSE_RUNS : REFRESH);
  return loaded;
}

/** What runs on runners ask the user, the oldest first; nothing is asked for without `active`. */
export function useQuestions(active = true): Loaded<RunQuestion[]> {
  const { api } = useProjects();
  const loaded = useLoaded(useCallback(async () => (active ? orNone(api.listQuestions()) : []), [api, active]));
  useNews(loaded.reload);
  return loaded;
}
