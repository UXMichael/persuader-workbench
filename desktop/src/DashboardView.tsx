// The page "Dashboard": cards that lead to the user's own work on the persuader-server, their work items ("ToDo") and
// the boards of their teams ("My Team"), to the workflows of agents, which start and stop there, and to its portfolios
// and projects. The last three have no other entry in the navigation. All these pages come from @uxmichael/persuader-projects.
// Only this app has the dashboard, the server's own interface does not.
import {
  ArrowLeftIcon,
  Badge,
  Button,
  Notice,
  Panel,
  SummaryCard,
  SummaryGrid,
  TextLink,
  TilesIcon,
  type KindMark,
} from "@uxmichael/glut";
import {
  ITEM_MARKS,
  MyTeamPage,
  ProjectsProvider,
  RunsPage,
  TodoPage,
  useOwnItems,
  useQuestions,
  useTeamWork,
  type Area,
} from "@uxmichael/persuader-projects";
import { useMemo, type ReactNode } from "react";
import { useTexts } from "./i18n";
import { LOOKS } from "./kinds";
import { SessionNotice, useServerSession } from "./ServerView";
import type { LibraryState } from "./library";
import { useSettings } from "./settings";
import { OpenRuns, useOpenRuns, WORKFLOW_TOOL, WorkflowSurroundings } from "./workflows";

const PAGES = {
  todo: { Page: TodoPage, look: ITEM_MARKS.task },
  team: { Page: MyTeamPage, look: LOOKS.team },
  runs: { Page: RunsPage, look: LOOKS.workflow },
};
export type DashboardPage = keyof typeof PAGES;
/** They open outside of the dashboard, as they are when something else leads there. */
const AREAS = { portfolios: LOOKS.portfolio, projects: LOOKS.project } satisfies Partial<Record<Area, KindMark>>;
export type DashboardArea = keyof typeof AREAS;
export const isOnDashboard = (area: Area): area is DashboardArea => area in AREAS;

export interface DashboardViewProps {
  /** The open page, null for the overview; it stays while the user is elsewhere in the app. */
  page: DashboardPage | null;
  onPage: (page: DashboardPage | null) => void;
  /** Shows the pages of the server at an address, or where they were. */
  onServer: (path?: string) => void;
  /** The models that agents of workflows can have. */
  library: LibraryState;
}

export function DashboardView(props: DashboardViewProps) {
  const { settings, change } = useSettings();
  const t = useTexts();
  const { server } = settings;
  if (server === null) {
    return (
      <Frame
        {...props}
        problem={
          <Notice kind="info" title={t("dashboard:noServer")}>
            <p>{t("dashboard:noServerHint")}</p>
            <Button small variant="primary" onClick={() => props.onServer()}>
              {t("dashboard:connect")}
            </Button>
          </Notice>
        }
      />
    );
  }
  return (
    <SignedIn
      key={server}
      {...props}
      server={server}
      onSignIn={() => {
        void change({ kind: "server", url: null });
        props.onServer();
      }}
    />
  );
}

function SignedIn(props: DashboardViewProps & { server: string; onSignIn: () => void }) {
  const t = useTexts();
  const session = useServerSession(props.server, props.onServer);
  const { me, host, pages } = session;
  const { server, library } = props;
  const surroundings = useMemo(() => ({ server, library }), [server, library]);
  const value = useMemo(() => pages && { ...pages, workflows: WORKFLOW_TOOL }, [pages]);
  const detail = me ? t("server:account", { name: me.name, host }) : host;
  if (!value) {
    const problem = <SessionNotice session={session} onSignIn={props.onSignIn} />;
    // Nothing is wrong while the server has not answered yet.
    return <Frame {...props} detail={detail} problem={me || session.failure ? problem : undefined} />;
  }
  return (
    <ProjectsProvider value={value}>
      <WorkflowSurroundings value={surroundings}>
        <Frame {...props} detail={detail} cards={<CountedCards {...props} />}>
          {(Page) => <Page />}
        </Frame>
      </WorkflowSurroundings>
    </ProjectsProvider>
  );
}

function Frame(
  props: DashboardViewProps & {
    /** Who is signed in, and where. */
    detail?: string;
    /** Why there are no pages. */
    problem?: ReactNode;
    cards?: ReactNode;
    children?: (Page: () => ReactNode) => ReactNode;
  },
) {
  const { page, onPage, onServer, detail, problem, cards, children } = props;
  const t = useTexts();
  if (page === null) {
    return (
      <main className="dashboard">
        <Panel kind={{ accent: "slate", icon: <TilesIcon /> }} title={t("dashboard:title")} subtitle={detail}>
          {problem}
          {cards ?? <Cards {...props} />}
        </Panel>
      </main>
    );
  }
  const { Page, look } = PAGES[page];
  return (
    <main className="dashboard dashboard--page">
      <TextLink icon={<ArrowLeftIcon />} onClick={() => onPage(null)}>
        {t("dashboard:back")}
      </TextLink>
      <Panel kind={look} title={t(`dashboard:page.${page}`)} subtitle={detail}>
        <div className="p-stack">
          {page === "runs" && <OpenRuns onOpen={onServer} />}
          {problem ?? children?.(Page)}
        </div>
      </Panel>
    </main>
  );
}

type CardsProps = Pick<DashboardViewProps, "onPage" | "onServer">;

interface Numbers {
  counts?: Partial<Record<DashboardPage, string>>;
  /** What belongs to the teams of the user. */
  team?: { projects: number; boards: number } | null;
}

function Cards({ onPage, onServer, counts, team }: CardsProps & Numbers) {
  const t = useTexts();
  // Known without a server.
  const runs = useOpenRuns().length;
  const all = { ...counts, runs: counts?.runs ?? (runs > 0 ? t("dashboard:runs", { count: runs }) : undefined) };
  return (
    <SummaryGrid aria-label={t("dashboard:pages")}>
      {(Object.keys(PAGES) as DashboardPage[]).map((page) => (
        <SummaryCard
          key={page}
          kind={PAGES[page].look}
          title={t(`dashboard:page.${page}`)}
          badge={all[page] && <Badge outline>{all[page]}</Badge>}
          detail={t(`dashboard:hint.${page}`)}
          figures={
            page === "team" && team
              ? [
                  { label: t("dashboard:projects"), value: team.projects },
                  { label: t("dashboard:boards"), value: team.boards },
                ]
              : undefined
          }
          onOpen={() => onPage(page)}
        />
      ))}
      {(Object.keys(AREAS) as DashboardArea[]).map((area) => (
        <SummaryCard
          key={area}
          kind={AREAS[area]}
          title={t(`dashboard:area.${area}`)}
          detail={t(`dashboard:hint.${area}`)}
          onOpen={() => onServer(`/${area}`)}
        />
      ))}
    </SummaryGrid>
  );
}

/** Without an answer there are no numbers; the page behind the card says why. */
function CountedCards(props: CardsProps) {
  const t = useTexts();
  const { value: own } = useOwnItems();
  const { value: team } = useTeamWork();
  const { value: questions } = useQuestions();
  return (
    <Cards
      {...props}
      counts={{
        todo: own ? t("dashboard:open", { count: own.items.length }) : undefined,
        // They matter more than how many runs are open.
        runs: questions?.length ? t("dashboard:questions", { count: questions.length }) : undefined,
      }}
      team={
        team && {
          projects: team.projects.length,
          boards: team.teams.reduce((sum, { boards }) => sum + boards.length, 0),
        }
      }
    />
  );
}
