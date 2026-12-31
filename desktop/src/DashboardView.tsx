// The page "Dashboard": cards that lead to the user's own work on the persuader-server, their work items ("ToDo") and
// the boards of their teams ("My Team"), and to its portfolios and projects, which have no other entry in the
// navigation. All these pages come from @uxmichael/persuader-projects.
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
  TodoPage,
  useOwnItems,
  useTeamBoards,
  type Area,
} from "@uxmichael/persuader-projects";
import type { ReactNode } from "react";
import { useTexts } from "./i18n";
import { LOOKS } from "./kinds";
import { SessionNotice, useServerSession } from "./ServerView";
import { useSettings } from "./settings";

const PAGES = { todo: { Page: TodoPage, look: ITEM_MARKS.task }, team: { Page: MyTeamPage, look: LOOKS.team } };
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
  const detail = me ? t("server:account", { name: me.name, host }) : host;
  if (!pages) {
    const problem = <SessionNotice session={session} onSignIn={props.onSignIn} />;
    // Nothing is wrong while the server has not answered yet.
    return <Frame {...props} detail={detail} problem={me || session.failure ? problem : undefined} />;
  }
  return (
    <ProjectsProvider value={pages}>
      <Frame {...props} detail={detail} cards={<CountedCards {...props} />}>
        {(Page) => <Page />}
      </Frame>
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
  const { page, onPage, detail, problem, cards, children } = props;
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
        {problem ?? children?.(Page)}
      </Panel>
    </main>
  );
}

type CardsProps = Pick<DashboardViewProps, "onPage" | "onServer">;

function Cards({ onPage, onServer, counts }: CardsProps & { counts?: Record<DashboardPage, string | undefined> }) {
  const t = useTexts();
  return (
    <SummaryGrid aria-label={t("dashboard:pages")}>
      {(Object.keys(PAGES) as DashboardPage[]).map((page) => (
        <SummaryCard
          key={page}
          kind={PAGES[page].look}
          title={t(`dashboard:page.${page}`)}
          badge={counts?.[page] && <Badge outline>{counts[page]}</Badge>}
          detail={t(`dashboard:hint.${page}`)}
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
  const { value: teams } = useTeamBoards();
  const boards = teams?.reduce((sum, { boards }) => sum + boards.length, 0);
  return (
    <Cards
      {...props}
      counts={{
        todo: own ? t("dashboard:open", { count: own.items.length }) : undefined,
        team: boards === undefined ? undefined : t("dashboard:boards", { count: boards }),
      }}
    />
  );
}
