// The pages "Portfolios", "Projects" and "Teams": those of a persuader-server, with its boards. The pages themselves come from
// @uxmichael/persuader-projects, which the server shows in the browser, too; here is what this app adds: the
// sign-in, the choice of the server and the workspaces of a project. The Rust side holds the token (src-tauri/src/servers.rs).
import {
  AccountButton,
  ArrowLeftIcon,
  Badge,
  Button,
  Entry,
  EntryList,
  Field,
  Input,
  Notice,
  Panel,
  TextLink,
} from "@uxmichael/glut";
import {
  areaOf,
  createApi,
  createCall,
  createLive,
  isWide,
  ProjectPages,
  ProjectsProvider,
  type ApiFailure,
  type Me,
  type ProjectsContext,
} from "@uxmichael/persuader-projects";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  cancelConnect,
  confirmRemoveServer,
  connectLive,
  connectServer,
  forgetToken,
  listServers,
  openLink,
  removeServer,
  requestServer,
  saveFile,
} from "./api";
import { ClaudeDesktop } from "./ClaudeDesktop";
import { language, useTexts } from "./i18n";
import { useSettings } from "./settings";
import { BoardWorkspaces, LocalWorkspaces, type WorkspaceActions } from "./serverProjects";
import type { LibraryState } from "./library";
import { WORKFLOW_TOOL, WorkflowSurroundings } from "./workflows";

/** The first page. */
export const SERVER_START = "/portfolios";

export interface ServerViewProps extends WorkspaceActions {
  /** The address of the open page on the server; it stays while the user is elsewhere in the app. */
  path: string;
  onPath: (path: string) => void;
  /** Leads back to the dashboard; missing on pages that have an entry of their own in the navigation. */
  onDashboard?: () => void;
  /** The models that agents of workflows can have. */
  library: LibraryState;
}

export function ServerView(props: ServerViewProps) {
  const { path, onPath, onDashboard } = props;
  const { settings, change } = useSettings();
  const choose = (url: string | null) => {
    // What is open there is of no use at another server, but its area is.
    onPath(`/${areaOf(path) ?? "portfolios"}`);
    void change({ kind: "server", url });
  };
  return (
    <main className={isWide(path) ? "server server--wide" : "server"}>
      {settings.server === null ? (
        <>
          <BackToDashboard onClick={onDashboard} />
          <Connect onConnected={choose} />
        </>
      ) : (
        <Session key={settings.server} {...props} server={settings.server} onLeave={() => choose(null)} />
      )}
    </main>
  );
}

function BackToDashboard({ onClick }: { onClick?: () => void }) {
  const t = useTexts();
  if (!onClick) return null;
  return (
    <TextLink icon={<ArrowLeftIcon />} onClick={onClick}>
      {t("dashboard:back")}
    </TextLink>
  );
}

/** Removes a server from this computer after asking; says whether it is gone. */
function useRemoveServer() {
  const { settings, change } = useSettings();
  return async (url: string) => {
    const assigned = Object.values(settings.workspaceProjects).filter(({ server }) => server === url).length;
    if (!(await confirmRemoveServer(new URL(url).host, assigned))) return false;
    await removeServer(url);
    await change({ kind: "removeServer", url });
    return true;
  };
}

/** Which server, and signing in there through the browser. */
function Connect({ onConnected }: { onConnected: (url: string) => void }) {
  const t = useTexts();
  const [servers, setServers] = useState<[url: string, signedIn: boolean][]>([]);
  const [url, setUrl] = useState("");
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** The address of the server that is being removed. */
  const [removing, setRemoving] = useState<string | null>(null);
  const askAndRemove = useRemoveServer();
  const load = useCallback(() => {
    listServers().then(setServers, (reason) => setError(String(reason)));
  }, []);
  useEffect(load, [load]);

  const connect = async (address: string) => {
    setWaiting(true);
    setError(null);
    try {
      onConnected(await connectServer(address));
    } catch (reason) {
      if (String(reason) !== "cancelled") setError(String(reason));
      setWaiting(false);
    }
  };
  const remove = async (address: string) => {
    setRemoving(address);
    setError(null);
    try {
      if (await askAndRemove(address)) load();
    } catch (reason) {
      setError(String(reason));
    }
    setRemoving(null);
  };
  // Nobody waits for the browser once the page is gone.
  useEffect(() => () => void cancelConnect(), []);

  if (waiting) {
    return (
      <Panel title={t("server:waiting")} actions={<Button onClick={() => void cancelConnect()}>{t("cancel")}</Button>}>
        <Notice kind="info" title={t("server:waitingHint")} />
      </Panel>
    );
  }
  return (
    <Panel title={t("server:title")} subtitle={t("server:subtitle")}>
      {error !== null && (
        <Notice kind="danger" title={t("failed")}>
          {error}
        </Notice>
      )}
      <form
        className="server-form"
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          void connect(url);
        }}
      >
        <Field label={t("server:url")} hint={t("server:urlHint")}>
          {(control) => (
            <Input
              {...control}
              required
              placeholder="https://persuader.example.com"
              value={url}
              onChange={(event) => setUrl(event.target.value)}
            />
          )}
        </Field>
        <Button type="submit" variant="primary" purpose="start" size="lg">
          {t("server:connect")}
        </Button>
      </form>
      {servers.length > 0 && (
        <EntryList aria-label={t("server:known")}>
          {servers.map(([address, signedIn]) => {
            const name = new URL(address).host;
            return (
              <Entry
                key={address}
                title={name}
                badges={signedIn && <Badge state="done">{t("server:signedIn")}</Badge>}
                actions={
                  <>
                    <Button
                      small
                      variant="ghost"
                      purpose="remove"
                      disabled={removing !== null}
                      aria-label={t("server:removeNamed", { name })}
                      onClick={() => void remove(address)}
                    >
                      {t("server:remove")}
                    </Button>
                    <Button
                      small
                      aria-label={t("server:signInAgainNamed", { name })}
                      onClick={() => void connect(address)}
                    >
                      {t("server:signInAgain")}
                    </Button>
                    {signedIn && (
                      <Button
                        small
                        variant="primary"
                        aria-label={t("openNamed", { name })}
                        onClick={() => onConnected(address)}
                      >
                        {t("open")}
                      </Button>
                    )}
                  </>
                }
              />
            );
          })}
        </EntryList>
      )}
    </Panel>
  );
}

/**
 * Who is signed in at the server in use; it leads to the page of the server. `place` is where the user is in the app:
 * with each change it looks again, because sessions end and people sign in as somebody else.
 */
export function AccountBox({ server, place, onOpen }: { server: string; place: string; onOpen: () => void }) {
  const t = useTexts();
  const [me, setMe] = useState<Me | null>(null);
  const [failure, setFailure] = useState<ApiFailure | null>(null);
  useEffect(() => {
    let isCurrent = true;
    const load = () => {
      const call = createCall((method, path, body) => requestServer(server, method, path, body));
      call<Me>("GET", "/api/v1/me").then(
        (me) => {
          if (!isCurrent) return;
          setMe(me);
          setFailure(null);
        },
        (reason) => isCurrent && setFailure(reason),
      );
    };
    load();
    window.addEventListener("focus", load);
    return () => {
      isCurrent = false;
      window.removeEventListener("focus", load);
    };
  }, [server, place]);
  const { host } = new URL(server);
  if (failure) {
    const isOut = failure.code === "sign_in_required";
    return (
      <AccountButton
        off
        name={t(isOut ? "server:signedOut" : "server:offline")}
        label={t(isOut ? "server:signedOutAt" : "server:offlineAt", { host })}
        onClick={onOpen}
      />
    );
  }
  return me && <AccountButton name={me.name} label={t("server:signedInAs", { name: me.name, host })} onClick={onOpen} />;
}

type Account = Me & { state: "pending" | "active" | "blocked" };

/** The user's session at a server, and with an active account what its pages need. */
export function useServerSession(server: string, navigate: (path: string) => void) {
  const shown = language();
  const { call, api, live } = useMemo(() => {
    const call = createCall((method, path, body) => requestServer(server, method, path, body));
    return { call, api: createApi(call), live: createLive(connectLive(server)) };
  }, [server]);
  const [me, setMe] = useState<Account | null>(null);
  const [failure, setFailure] = useState<ApiFailure | null>(null);
  const load = useCallback(() => {
    setFailure(null);
    call<Account>("GET", "/api/v1/me").then(setMe, setFailure);
  }, [call]);
  useEffect(load, [load]);
  // The pages load again when this changes, but the application may pass a new function each time.
  const goTo = useRef(navigate);
  goTo.current = navigate;
  const pages = useMemo<ProjectsContext | null>(
    () =>
      me?.state === "active"
        ? {
            api,
            me,
            live,
            language: shown,
            navigate: (path) => goTo.current(path),
            openLink: (url) => void openLink(url),
            saveFile,
          }
        : null,
    [api, me, live, shown],
  );
  /** False when the server refuses, which `failure` then explains. */
  const signOut = async () => {
    try {
      await call("DELETE", "/api/v1/session");
    } catch (reason) {
      // Then there is no session any more, which is what the user wants.
      if ((reason as ApiFailure).code !== "sign_in_required") {
        setFailure(reason as ApiFailure);
        return false;
      }
    }
    await forgetToken(server);
    return true;
  };
  return { me, failure, pages, load, signOut, host: new URL(server).host };
}
export type ServerSession = ReturnType<typeof useServerSession>;

/** Why the user cannot work at the server, and what helps. */
export function SessionNotice({ session, onSignIn }: { session: ServerSession; onSignIn: () => void }) {
  const { me, failure, load } = session;
  const t = useTexts();
  return (
    <>
      {failure && (
        <Notice
          kind="danger"
          title={
            failure.code === "sign_in_required"
              ? t("server:ended")
              : failure.code === "unreachable"
                ? t("server:unreachable")
                : t("failed")
          }
        >
          {failure.code !== "sign_in_required" && <p>{failure.message}</p>}
          <Button small onClick={failure.code === "sign_in_required" ? onSignIn : load}>
            {failure.code === "sign_in_required" ? t("server:signInAgain") : t("server:retry")}
          </Button>
        </Notice>
      )}
      {me && me.state !== "active" && (
        <Notice kind="info" title={t(me.state === "blocked" ? "server:blocked" : "server:pending")}>
          <Button small onClick={load}>
            {t("server:retry")}
          </Button>
        </Notice>
      )}
    </>
  );
}

/** The pages of a server for the user who is signed in there. */
function Session(props: ServerViewProps & { server: string; onLeave: () => void }) {
  const { server, path, onPath, library, onLeave, onOpenWorkspace, onAddWorkspace } = props;
  const t = useTexts();
  const session = useServerSession(server, onPath);
  const { me, pages, host } = session;
  const surroundings = useMemo(() => ({ server, library }), [server, library]);
  const [removing, setRemoving] = useState(false);
  const [explaining, setExplaining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const askAndRemove = useRemoveServer();
  const remove = async () => {
    setRemoving(true);
    setError(null);
    try {
      if (await askAndRemove(server)) return onLeave();
    } catch (reason) {
      setError(String(reason));
    }
    setRemoving(false);
  };

  return (
    <>
      <div className="server-head">
        <BackToDashboard onClick={props.onDashboard} />
        <span className="server-account" title={server}>
          {me ? t("server:account", { name: me.name, host }) : host}
        </span>
        {pages && (
          <Button small variant="ghost" onClick={() => setExplaining(true)}>
            {t("server:claude.button")}
          </Button>
        )}
        <Button small variant="ghost" onClick={onLeave}>
          {t("server:other")}
        </Button>
        <Button small variant="ghost" purpose="remove" disabled={removing} onClick={() => void remove()}>
          {t("server:removeThis")}
        </Button>
        {me && (
          <Button small onClick={() => void session.signOut().then((done) => done && onLeave())}>
            {t("server:signOut")}
          </Button>
        )}
      </div>
      {error !== null && (
        <Notice kind="danger" title={t("failed")}>
          {error}
        </Notice>
      )}
      <SessionNotice session={session} onSignIn={onLeave} />
      {explaining && <ClaudeDesktop server={server} onClose={() => setExplaining(false)} />}
      {pages && (
        <ProjectsProvider
          value={{
            ...pages,
            workflows: WORKFLOW_TOOL,
            projectExtra: ({ id, name }) => (
              <LocalWorkspaces
                project={{ server, project: id, name }}
                onOpenWorkspace={onOpenWorkspace}
                onAddWorkspace={onAddWorkspace}
              />
            ),
            boardExtra: ({ id, name, project }) => (
              <BoardWorkspaces
                project={{ server, project: project.id, name: project.name }}
                board={{ board: id, name }}
                onOpenWorkspace={onOpenWorkspace}
                onAddWorkspace={onAddWorkspace}
              />
            ),
          }}
        >
          <WorkflowSurroundings value={surroundings}>
            <ProjectPages path={path} />
          </WorkflowSurroundings>
        </ProjectsProvider>
      )}
    </>
  );
}
