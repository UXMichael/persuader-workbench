// The page "Server": portfolios, projects and boards on a persuader-server. The pages themselves come from
// @uxmichael/persuader-projects, which the server shows in the browser, too; here is what this app adds: the
// sign-in and the choice of the server. The Rust side holds the token (src-tauri/src/servers.rs).
import { Badge, Button, Entry, EntryList, Field, Input, Notice, Panel, Segment } from "@uxmichael/glut";
import {
  areaOf,
  AREAS,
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
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { cancelConnect, connectLive, connectServer, forgetServer, listServers, openLink, requestServer } from "./api";
import { language, useTexts } from "./i18n";
import { useSettings } from "./settings";

/** The first page after the sign-in. */
export const SERVER_START = "/portfolios";

export interface ServerViewProps {
  /** The address of the open page on the server; it stays while the user is elsewhere in the app. */
  path: string;
  onPath: (path: string) => void;
}

export function ServerView({ path, onPath }: ServerViewProps) {
  const { settings, change } = useSettings();
  const choose = (url: string | null) => {
    onPath(SERVER_START);
    void change({ kind: "server", url });
  };
  return (
    <main className={isWide(path) ? "server server--wide" : "server"}>
      {settings.server === null ? (
        <Connect onConnected={choose} />
      ) : (
        <Session key={settings.server} server={settings.server} path={path} onPath={onPath} onLeave={() => choose(null)} />
      )}
    </main>
  );
}

/** Which server, and signing in there through the browser. */
function Connect({ onConnected }: { onConnected: (url: string) => void }) {
  const t = useTexts();
  const [servers, setServers] = useState<[url: string, signedIn: boolean][]>([]);
  const [url, setUrl] = useState("");
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState<string | null>(null);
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
        <Button type="submit" variant="primary">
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
                badges={signedIn && <Badge tone="ok">{t("server:signedIn")}</Badge>}
                actions={
                  <>
                    <Button
                      small
                      variant="ghost"
                      aria-label={t("server:forgetNamed", { name })}
                      onClick={() => void forgetServer(address).then(load, (reason) => setError(String(reason)))}
                    >
                      {t("server:forget")}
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

type Account = Me & { state: "pending" | "active" | "blocked" };

/** The pages of a server for the user who is signed in there. */
function Session(props: ServerViewProps & { server: string; onLeave: () => void }) {
  const { server, path, onPath, onLeave } = props;
  const t = useTexts();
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
  const pages = useMemo<ProjectsContext | null>(
    () => me && { api, me, live, language: shown, navigate: onPath, openLink: (url) => void openLink(url) },
    [api, me, live, shown, onPath],
  );
  const signOut = async () => {
    try {
      await call("DELETE", "/api/v1/session");
    } catch (reason) {
      // Then there is no session any more, which is what the user wants.
      if ((reason as ApiFailure).code !== "sign_in_required") return setFailure(reason as ApiFailure);
    }
    await forgetServer(server);
    onLeave();
  };
  const host = new URL(server).host;

  return (
    <>
      <div className="server-head">
        {me?.state === "active" && (
          <Segment
            label={t("server:pages")}
            options={AREAS.map((value) => ({ value, label: t(`server:area.${value}`) }))}
            value={areaOf(path) ?? "portfolios"}
            onChange={(area) => onPath(`/${area}`)}
          />
        )}
        <span className="server-account" title={server}>
          {me ? t("server:account", { name: me.name, host }) : host}
        </span>
        <Button small variant="ghost" onClick={onLeave}>
          {t("server:other")}
        </Button>
        {me && (
          <Button small onClick={() => void signOut()}>
            {t("server:signOut")}
          </Button>
        )}
      </div>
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
          <Button small onClick={failure.code === "sign_in_required" ? onLeave : load}>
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
      {pages && me?.state === "active" && (
        <ProjectsProvider value={pages}>
          <ProjectPages path={path} />
        </ProjectsProvider>
      )}
    </>
  );
}
