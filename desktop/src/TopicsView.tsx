// Knowledge from persuader-servers: areas of the documents that are connected to a topic. Opening the tab loads what
// is new there. What the user changed goes to the server only from here, after they have seen and chosen it, because
// it is for everybody who reads the topic. The Rust side does the sync (src-tauri/src/topics.rs), without an agent.
import {
  Badge,
  Button,
  ChangeList,
  Entry,
  EntryList,
  Field,
  FileActions,
  FileList,
  FileName,
  Input,
  Notice,
  Segment,
} from "@uxmichael/glut";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  confirmTheirs,
  connectTopic,
  disconnectTopic,
  listConnectedTopics,
  listTopics,
  projectTopics,
  syncTopic,
  type ConnectedTopic,
  type Scope,
  type ServerProject,
  type ServerTopics,
  type SyncChoice,
  type SyncReport,
  type Topic,
} from "./api";
import { visible } from "./chat";
import { isArea } from "./config";
import { formatDate, useTexts } from "./i18n";

/** The state of a connected area since the tab was opened. */
type Outcome = "running" | { report: SyncReport } | { error: string };

const keyOf = ({ scope, area }: ConnectedTopic) => `${scope}/${area}`;
const hostOf = (server: string) => new URL(server).host;

/** Local changes, of which the user chooses those for the server. */
function Changes(props: {
  name: string;
  report: SyncReport;
  disabled: boolean;
  onChoose: (choices: Record<string, SyncChoice>) => void;
}) {
  const t = useTexts();
  const { report, disabled } = props;
  // A deletion is for everybody, so it is chosen by hand.
  const [selected, setSelected] = useState(
    () => new Set(report.pending.filter(({ change }) => change !== "deleted").map(({ name }) => name)),
  );
  const names = report.pending.map(({ name }) => name).filter((name) => selected.has(name));
  const all = (choice: SyncChoice) => Object.fromEntries(names.map((name) => [name, choice]));
  const label = t("knowledge:topics.pending", { name: props.name });
  return (
    <section aria-label={label}>
      <h3 className="topic-heading">{label}</h3>
      <p className="origin">{report.can_edit ? t("knowledge:topics.pendingHint") : t("knowledge:topics.readOnly")}</p>
      <ChangeList
        aria-label={label}
        items={report.pending.map(({ name, change }) => ({ name, kind: change }))}
        selected={selected}
        onSelect={setSelected}
        disabled={disabled}
      />
      <div className="row topic-actions">
        {report.can_edit && (
          <Button
            small
            variant="primary"
            disabled={disabled || names.length === 0}
            onClick={() => props.onChoose(all("upload"))}
          >
            {t("knowledge:topics.upload", { count: names.length })}
          </Button>
        )}
        <Button
          small
          variant="ghost"
          purpose="remove"
          disabled={disabled || names.length === 0}
          onClick={async () => {
            if (await confirmTheirs(names.length)) props.onChoose(all("theirs"));
          }}
        >
          {t("knowledge:topics.revert")}
        </Button>
      </div>
    </section>
  );
}

function Conflicts(props: {
  report: SyncReport;
  disabled: boolean;
  onChoose: (choices: Record<string, SyncChoice>) => void;
}) {
  const t = useTexts();
  const { report, disabled, onChoose } = props;
  return (
    <section aria-label={t("knowledge:topics.conflicts")}>
      <h3 className="topic-heading">{t("knowledge:topics.conflicts")}</h3>
      <FileList>
        {report.conflicts.map(({ name, deleted }) => {
          const shown = visible(name);
          return (
            <li key={name}>
              <FileActions
                name={<FileName name={shown} />}
                size={deleted ? t("knowledge:topics.conflictDeleted") : ""}
              >
                {report.can_edit && (
                  <Button
                    small
                    disabled={disabled}
                    aria-label={t("knowledge:topics.mineNamed", { name: shown })}
                    onClick={() => onChoose({ [name]: "mine" })}
                  >
                    {t("knowledge:topics.mine")}
                  </Button>
                )}
                <Button
                  small
                  disabled={disabled}
                  aria-label={t("knowledge:topics.theirsNamed", { name: shown })}
                  onClick={async () => {
                    if (await confirmTheirs(1)) onChoose({ [name]: "theirs" });
                  }}
                >
                  {t("knowledge:topics.theirs")}
                </Button>
              </FileActions>
            </li>
          );
        })}
      </FileList>
    </section>
  );
}

function ConnectedArea(props: {
  connection: ConnectedTopic;
  outcome: Outcome | undefined;
  onSync: (choices?: Record<string, SyncChoice>) => void;
  onDisconnect: () => void;
}) {
  const t = useTexts();
  const { connection, outcome } = props;
  const running = outcome === "running" || outcome === undefined;
  // It stays visible while the next sync runs.
  const last = useRef<SyncReport | null>(null);
  if (typeof outcome === "object") last.current = "report" in outcome ? outcome.report : null;
  const report = last.current;
  const error = typeof outcome === "object" && "error" in outcome ? outcome.error : null;
  const open = report ? report.pending.length + report.conflicts.length + report.failed.length : 0;
  const loaded = report ? report.downloaded + report.removed : 0;
  const name = visible(connection.area);
  const time =
    connection.synced !== null &&
    formatDate(new Date(connection.synced * 1000), { dateStyle: "medium", timeStyle: "short" });
  return (
    <Entry
      title={name}
      meta={t("knowledge:topics.origin", { topic: visible(connection.name), host: hostOf(connection.server) })}
      badges={
        <>
          <Badge outline>{t(`scope.${connection.scope}`)}</Badge>
          {running ? (
            <Badge state="running">{t("knowledge:topics.syncing")}</Badge>
          ) : (
            error === null &&
            (open === 0 ? (
              <Badge state="done">{t("knowledge:topics.current")}</Badge>
            ) : (
              <Badge state="incomplete">{t("knowledge:topics.attention", { count: open })}</Badge>
            ))
          )}
        </>
      }
      description={
        <>
          {time && t("knowledge:topics.synced", { time })}
          {loaded > 0 && ` ${t("knowledge:topics.loaded", { count: loaded })}`}
        </>
      }
      actions={
        <>
          <Button
            small
            variant="ghost"
            purpose="remove"
            disabled={running}
            aria-label={t("knowledge:topics.disconnectNamed", { name })}
            onClick={props.onDisconnect}
          >
            {t("knowledge:topics.disconnect")}
          </Button>
          <Button
            small
            state={running ? "loading" : error !== null ? "error" : undefined}
            aria-label={t("knowledge:topics.syncNamed", { name })}
            onClick={() => props.onSync()}
          >
            {t(running ? "knowledge:topics.syncing" : error !== null ? "tryAgain" : "knowledge:topics.sync")}
          </Button>
        </>
      }
    >
      {(error !== null || open > 0) && (
        <div className="topic-details">
          {error !== null && (
            <Notice kind="danger" title={t("failed")}>
              {visible(error)}
            </Notice>
          )}
          {report && report.conflicts.length > 0 && (
            <Conflicts report={report} disabled={running} onChoose={props.onSync} />
          )}
          {report && report.pending.length > 0 && (
            <Changes
              // Other changes, another choice.
              key={JSON.stringify(report.pending)}
              name={name}
              report={report}
              disabled={running}
              onChoose={props.onSync}
            />
          )}
          {report && report.failed.length > 0 && (
            <Notice kind="warn" title={t("knowledge:topics.problems")}>
              <ul>
                {report.failed.map((failed) => (
                  <li key={failed.name}>
                    {visible(failed.name)}: {visible(failed.message)}
                  </li>
                ))}
              </ul>
            </Notice>
          )}
        </div>
      )}
    </Entry>
  );
}

/** A topic that can be connected, with the form for it once the user wants to. */
function AvailableTopic(props: {
  topic: Topic;
  /** The name of the project of this workspace, when the topic belongs to it. */
  project?: string;
  onConnect: (scope: Scope, area: string) => Promise<void>;
}) {
  const { topic, project, onConnect } = props;
  const t = useTexts();
  const [open, setOpen] = useState(false);
  const [scope, setScope] = useState<Scope>("project");
  const [area, setArea] = useState(topic.key);
  const [running, setRunning] = useState(false);
  const name = visible(topic.name);
  const valid = isArea(area.trim());
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!valid) return;
    setRunning(true);
    await onConnect(scope, area.trim());
    setRunning(false);
  };
  return (
    <Entry
      title={name}
      meta={t("knowledge:topics.documents", { count: topic.documents })}
      badges={
        <>
          {project !== undefined && <Badge outline>{t("knowledge:topics.ofProject", { name: visible(project) })}</Badge>}
          {topic.can_edit && <Badge outline>{t("knowledge:topics.canEdit")}</Badge>}
        </>
      }
      description={visible(topic.description)}
      actions={
        !open && (
          <Button small aria-label={t("knowledge:topics.connectNamed", { name })} onClick={() => setOpen(true)}>
            {t("knowledge:topics.connect")}
          </Button>
        )
      }
    >
      {open && (
        <form className="note-form" aria-label={t("knowledge:topics.connectNamed", { name })} onSubmit={submit}>
          <Segment
            label={t("knowledge:topics.scope")}
            options={(["project", "user"] as const).map((value) => ({ value, label: t(`scope.${value}`) }))}
            value={scope}
            onChange={setScope}
          />
          <Field
            label={t("knowledge:topics.area")}
            hint={t("knowledge:topics.areaHint")}
            error={valid ? undefined : t("knowledge:area.invalid")}
          >
            {(control) => (
              <Input {...control} autoFocus value={area} onChange={(event) => setArea(event.target.value)} />
            )}
          </Field>
          <div className="row">
            <Button type="submit" small variant="primary" state={running ? "loading" : undefined} disabled={!running && !valid}>
              {t(running ? "knowledge:topics.connecting" : "knowledge:topics.connect")}
            </Button>
            <Button small variant="ghost" onClick={() => setOpen(false)}>
              {t("cancel")}
            </Button>
          </div>
        </form>
      )}
    </Entry>
  );
}

export interface TopicsViewProps {
  /** The folder whose documents these are. */
  project: string;
  /** The project on a server that the workspace belongs to: its topics come first. */
  assigned?: ServerProject;
  active: boolean;
}

export function TopicsView({ project, assigned, active }: TopicsViewProps) {
  const t = useTexts();
  const [servers, setServers] = useState<ServerTopics[] | null>(null);
  const [connections, setConnections] = useState<ConnectedTopic[] | null>(null);
  const [outcomes, setOutcomes] = useState<Record<string, Outcome>>({});
  const [preferred, setPreferred] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  /** The area that was disconnected last. */
  const [told, setTold] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const list = await listConnectedTopics(project);
    setConnections(list);
    return list;
  }, [project]);

  const sync = useCallback(
    async (connection: ConnectedTopic, choices?: Record<string, SyncChoice>) => {
      const set = (outcome: Outcome) => setOutcomes((all) => ({ ...all, [keyOf(connection)]: outcome }));
      set("running");
      try {
        set({ report: await syncTopic(project, connection, choices) });
      } catch (reason) {
        set({ error: String(reason) });
      }
    },
    [project],
  );

  const syncAll = useCallback(
    async (list: ConnectedTopic[]) => {
      // One after the other: areas of the same folder share a lock.
      for (const connection of list) await sync(connection);
      await reload();
    },
    [reload, sync],
  );

  useEffect(() => {
    if (!active) return;
    setError(null);
    setTold(null);
    const failed = (reason: unknown) => setError(String(reason));
    listTopics().then(setServers, failed);
    reload().then(syncAll).catch(failed);
  }, [active, reload, syncAll]);

  useEffect(() => {
    if (!active || !assigned) return setPreferred([]);
    // Without them the topics are only in another order.
    projectTopics(assigned).then(setPreferred, () => setPreferred([]));
  }, [active, assigned]);

  const run = async (request: () => Promise<void>) => {
    setError(null);
    setTold(null);
    try {
      await request();
    } catch (reason) {
      setError(String(reason));
    }
  };

  const isConnected = (server: string, topic: Topic) =>
    connections?.some((connection) => connection.server === server && connection.topic === topic.key) ?? false;

  return (
    <>
      <p className="description">{t("knowledge:topics.intro")}</p>
      {error && (
        <Notice kind="danger" title={t("failed")}>
          {visible(error)}
        </Notice>
      )}
      {told !== null && <Notice kind="info" title={t("knowledge:topics.disconnected", { name: visible(told) })} />}
      <h2 className="topic-heading">{t("knowledge:topics.connected")}</h2>
      {connections?.length === 0 && <p className="origin">{t("knowledge:topics.none")}</p>}
      <EntryList aria-label={t("knowledge:topics.connected")}>
        {connections?.map((connection) => (
          <ConnectedArea
            key={keyOf(connection)}
            connection={connection}
            outcome={outcomes[keyOf(connection)]}
            onSync={(choices) => void run(async () => {
              await sync(connection, choices);
              await reload();
            })}
            onDisconnect={() => void run(async () => {
              await disconnectTopic(project, connection);
              setTold(connection.area);
              await reload();
            })}
          />
        ))}
      </EntryList>
      {servers?.length === 0 && <Notice kind="info" title={t("knowledge:topics.noServer")} />}
      {servers?.map(({ server, signed_in, topics, error }) => {
        const host = hostOf(server);
        const ofProject = ({ key }: Topic) => assigned?.server === server && preferred.includes(key);
        const free = topics.filter((topic) => !isConnected(server, topic));
        const open = [...free.filter(ofProject), ...free.filter((topic) => !ofProject(topic))];
        return (
          <section key={server} aria-label={t("knowledge:topics.available", { host })}>
            <h2 className="topic-heading">{t("knowledge:topics.available", { host })}</h2>
            {!signed_in && <p className="origin">{t("knowledge:topics.signedOut", { host })}</p>}
            {error && (
              <Notice kind="danger" title={t("failed")}>
                {visible(error)}
              </Notice>
            )}
            {signed_in && !error && open.length === 0 && (
              <p className="origin">
                {topics.length === 0 ? t("knowledge:topics.noTopics") : t("knowledge:topics.allConnected")}
              </p>
            )}
            <EntryList aria-label={t("knowledge:topics.available", { host })}>
              {open.map((topic) => (
                <AvailableTopic
                  key={topic.id}
                  topic={topic}
                  project={ofProject(topic) ? assigned?.name : undefined}
                  onConnect={(scope, area) =>
                    run(async () => {
                      const name = await connectTopic(project, scope, server, topic.key, area);
                      const list = await reload();
                      const added = list.find((it) => it.scope === scope && it.area === name);
                      if (added) await sync(added);
                      await reload();
                    })
                  }
                />
              ))}
            </EntryList>
          </section>
        );
      })}
    </>
  );
}
