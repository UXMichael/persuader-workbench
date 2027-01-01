// The page "Extensions": what is installed for the user and the open project, and
// the catalog. The rules are in the crate persuader-extensions; installing never
// allows anything, and only what is shown here can be allowed.
import {
  Badge,
  Button,
  CodeBlock,
  Disclosure,
  Entry,
  EntryList,
  Field,
  Input,
  Notice,
  Panel,
  PlusIcon,
  Segment,
} from "@uxmichael/glut";
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  allowExtension,
  chooseExtension,
  confirmDelete,
  installExtension,
  listExtensions,
  listOfferedExtensions,
  openLink,
  removeExtension,
  turnOffExtension,
  updateExtension,
  type Extension,
  type ExtensionHook,
  type ExtensionOverview,
  type ExtensionScope,
  type ServerOffers,
} from "./api";
import { visible, visibleFile } from "./chat";
import { fromSource, useTexts } from "./i18n";
import { LOOKS } from "./kinds";

export interface ExtensionsState {
  /** Null until it is read. */
  overview: ExtensionOverview | null;
  error: string | null;
  reload: () => Promise<void>;
  /** Shows what a change returned. */
  show: (overview: ExtensionOverview) => void;
}

/** The extensions of the user and of `project`. */
export function useExtensions(project: string | null, revision: string): ExtensionsState {
  const [overview, setOverview] = useState<ExtensionOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  // An older answer does not replace a newer one or that of another project.
  const latest = useRef(0);
  const show = useCallback((next: ExtensionOverview) => {
    latest.current += 1;
    setOverview(next);
    setError(null);
  }, []);
  const reload = useCallback(async () => {
    const mine = ++latest.current;
    try {
      const next = await listExtensions(project);
      if (latest.current === mine) show(next);
    } catch (reason) {
      if (latest.current === mine) setError(String(reason));
    }
  }, [project, show]);
  useEffect(() => {
    void reload();
    const refresh = () => void reload();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [reload, revision]);
  return { overview, error, reload, show };
}

/** For the button of an action: whether it is under way, and otherwise whether it can start. */
const working = (is: boolean, disabled: boolean) => (is ? { state: "loading" as const } : { disabled });

const isOpen = ({ state }: Extension) => state === "new" || state === "changed";

/** How many extensions wait for the user's decision. */
export const waitingCount = ({ overview }: ExtensionsState) =>
  overview?.installed.filter(isOpen).length ?? 0;

/** The agent profiles that allowed extensions bring. */
export const extensionProfiles = ({ overview }: ExtensionsState) =>
  (overview?.installed ?? [])
    .filter(({ state }) => state === "on")
    .flatMap(({ profiles }) => Object.keys(profiles));

const BADGES = {
  new: "incomplete",
  changed: "incomplete",
  on: "done",
  off: "paused",
} as const;

export function ExtensionsView(props: {
  project: string | null;
  state: ExtensionsState;
  /** The agents that run use the old state until they are started again. */
  onChanged: (scope: ExtensionScope) => void;
}) {
  const t = useTexts();
  const { project, state, onChanged } = props;
  const { overview, error, show } = state;
  const [failure, setFailure] = useState<string | null>(null);
  const [upToDate, setUpToDate] = useState<string | null>(null);
  /** What is under way, see `run`. */
  const [doing, setDoing] = useState<string | null>(null);
  const busy = doing !== null;
  const [offers, setOffers] = useState<ServerOffers[]>([]);
  useEffect(() => {
    let shown = true;
    listOfferedExtensions().then(
      (next) => shown && setOffers(next),
      (reason) => shown && setFailure(String(reason)),
    );
    return () => {
      shown = false;
    };
  }, []);

  /**
   * `what` names the button that shows that it works: the source of an installation, the folder of an update or "form".
   * `changed`: the extension whose effect on running agents changes.
   */
  const run = async (what: string, request: Promise<ExtensionOverview>, changed?: Extension) => {
    setDoing(what);
    setUpToDate(null);
    try {
      const next = await request;
      show(next);
      setFailure(null);
      // Agents follow everything else with the next message.
      if (changed && changed.prompts.length > 0) onChanged(changed.scope);
      return next;
    } catch (reason) {
      setFailure(String(reason));
      // What is shown may be out of date.
      void state.reload();
      return null;
    } finally {
      setDoing(null);
    }
  };

  const update = async (extension: Extension, source: string | null) => {
    const used = extension.state === "on" ? extension : undefined;
    const next = await run(extension.dir, updateExtension(project, extension.dir, source), used);
    const now = next?.installed.find(({ dir }) => dir === extension.dir);
    if (now?.fingerprint === extension.fingerprint) setUpToDate(extension.name);
    return next !== null;
  };

  const installed = overview?.installed ?? [];
  const waiting = installed.filter(isOpen).length;

  return (
    <main className="extensions">
      <h2 className="title-2">{t("extensions:title")}</h2>
      <p className="page-description">
        {t("extensions:intro")}
      </p>
      {error && (
        <Notice kind="danger" title={t("extensions:unreadable")}>
          {error}
        </Notice>
      )}
      {failure && (
        <Notice kind="danger" title={t("failed")}>
          {visible(failure)}
        </Notice>
      )}
      {upToDate !== null && (
        <Notice kind="ok" title={t("extensions:upToDate", { name: upToDate })} />
      )}
      {waiting > 0 && (
        <Notice
          kind="warn"
          title={t("extensions:waiting", { count: waiting })}
        >
          {t("extensions:waitingHint")}
        </Notice>
      )}
      {overview?.problems.map((problem) => (
        <Notice key={problem} kind="warn" title={t("extensions:leftOut")}>
          {visible(problem)}
        </Notice>
      ))}
      <Panel small title={t("extensions:installed.title")}>
        {installed.length === 0 ? (
          <p className="origin">
            {overview ? t("extensions:installed.empty") : t("loading")}
          </p>
        ) : (
          <EntryList aria-label={t("extensions:installed.label")}>
            {installed.map((extension) => (
              <Installed
                // Opens the details again when there is something new to decide.
                key={`${extension.dir} ${isOpen(extension) ? extension.fingerprint : ""}`}
                extension={extension}
                disabled={busy}
                updating={doing === extension.dir}
                onAllow={() =>
                  void run("", allowExtension(project, extension.dir, extension.fingerprint), extension)
                }
                onTurnOff={() => void run("", turnOffExtension(project, extension.dir), extension)}
                onUpdate={(source) => update(extension, source)}
                onRemove={async () => {
                  if (!(await confirmDelete(extension.name))) return;
                  const used = extension.state === "on" ? extension : undefined;
                  await run("", removeExtension(project, extension.dir), used);
                }}
              />
            ))}
          </EntryList>
        )}
      </Panel>
      {offers.map((offer) => (
        <Offered
          key={offer.server}
          offer={offer}
          installed={installed}
          sources={overview?.sources ?? {}}
          disabled={busy || overview === null}
          doing={doing}
          onInstall={(source) => void run(source, installExtension(project, source, "user"))}
          onUpdate={(extension) => void update(extension, null)}
        />
      ))}
      <Panel small title={t("extensions:catalog.title")} subtitle={t("extensions:catalog.subtitle")}>
        <EntryList aria-label={t("extensions:catalog.title")}>
          {(overview?.catalog ?? []).map((entry) => (
            <Entry
              key={entry.name}
              kind={LOOKS.extension}
              title={entry.name}
              meta={entry.version}
              description={
                entry.requires
                  ? t("extensions:catalog.needs", {
                      description: fromSource("catalog", entry.description),
                      requires: fromSource("catalog", entry.requires),
                    })
                  : fromSource("catalog", entry.description)
              }
              badges={installed.some(({ name }) => name === entry.name) && <Badge state="installed">{t("extensions:installed.title")}</Badge>}
              actions={
                !installed.some(({ name }) => name === entry.name) && (
                  <Button
                    small
                    purpose="start"
                    icon={<PlusIcon />}
                    aria-label={t("extensions:action.installNamed", { name: entry.name })}
                    {...working(doing === entry.name, busy)}
                    onClick={() => void run(entry.name, installExtension(project, entry.name, "user"))}
                  >
                    {t(doing === entry.name ? "extensions:action.installing" : "extensions:action.install")}
                  </Button>
                )
              }
            />
          ))}
        </EntryList>
      </Panel>
      <InstallForm
        project={project}
        busy={busy}
        installing={doing === "form"}
        onInstall={async (source, scope) => (await run("form", installExtension(project, source, scope))) !== null}
      />
    </main>
  );
}

/** What a persuader-server offers. Installing asks nothing, because it allows nothing. */
function Offered(props: {
  offer: ServerOffers;
  installed: Extension[];
  sources: Record<string, string>;
  disabled: boolean;
  /** What is under way, see `run`. */
  doing: string | null;
  onInstall: (source: string) => void;
  onUpdate: (extension: Extension) => void;
}) {
  const t = useTexts();
  const { offer, installed, sources, disabled, doing } = props;
  const title = t("extensions:offered.title", { server: new URL(offer.server).host });
  return (
    <Panel small title={title} subtitle={t("extensions:offered.subtitle")}>
      {offer.error !== null && (
        <Notice kind="warn" title={t("extensions:offered.unreachable")}>
          {visible(offer.error)}
        </Notice>
      )}
      {offer.error === null && offer.extensions.length === 0 && (
        <p className="origin">{t(`extensions:offered.${offer.signed_in ? "empty" : "signedOut"}`)}</p>
      )}
      {offer.extensions.length > 0 && (
        <EntryList aria-label={title}>
          {offer.extensions.map(({ name, contents, fingerprint, source }) => {
            const same = installed.filter((extension) => extension.name === name);
            const older = same.find(({ dir }) => sources[dir] === source);
            const current = same.some((extension) => extension.fingerprint === fingerprint);
            const description = visible(contents.description ?? "");
            return (
              <Entry
                key={name}
                kind={LOOKS.extension}
                title={name}
                meta={visible(contents.version ?? "")}
                description={
                  contents.requires
                    ? t("extensions:catalog.needs", { description, requires: visible(contents.requires) })
                    : description
                }
                badges={
                  current ? (
                    <Badge state="installed">{t("extensions:installed.title")}</Badge>
                  ) : older ? (
                    <Badge state="incomplete">{t("extensions:offered.otherVersion")}</Badge>
                  ) : (
                    same.length > 0 && <Badge outline>{t("extensions:offered.fromElsewhere")}</Badge>
                  )
                }
                actions={
                  same.length === 0 ? (
                    <Button
                      small
                      purpose="start"
                      icon={<PlusIcon />}
                      aria-label={t("extensions:action.installNamed", { name })}
                      {...working(doing === source, disabled)}
                      onClick={() => props.onInstall(source)}
                    >
                      {t(doing === source ? "extensions:action.installing" : "extensions:action.install")}
                    </Button>
                  ) : (
                    older &&
                    !current && (
                      <Button
                        small
                        aria-label={t("extensions:offered.updateNamed", { name })}
                        {...working(doing === older.dir, disabled)}
                        onClick={() => props.onUpdate(older)}
                      >
                        {t(doing === older.dir ? "extensions:action.updating" : "extensions:action.update")}
                      </Button>
                    )
                  )
                }
              />
            );
          })}
        </EntryList>
      )}
    </Panel>
  );
}

function Installed(props: {
  extension: Extension;
  disabled: boolean;
  updating: boolean;
  onAllow: () => void;
  onTurnOff: () => void;
  /** From the known source if null; false if that failed. */
  onUpdate: (source: string | null) => Promise<boolean>;
  onRemove: () => void;
}) {
  const t = useTexts();
  const { extension, disabled, updating } = props;
  const { name, state } = extension;
  const [open, setOpen] = useState(isOpen(extension));
  // Asked for once the known source did not work, or none is known.
  const [asksSource, setAsksSource] = useState(false);
  const [source, setSource] = useState("");
  const update = async (from: string | null) => setAsksSource(!(await props.onUpdate(from)));
  return (
    <Entry
      kind={LOOKS.extension}
      title={name}
      meta={visible(extension.version)}
      badges={
        <>
          <Badge state={BADGES[state]}>{t(`extensions:state.${state}`)}</Badge>
          {extension.scope === "project" && <Badge outline>{t("scope.project")}</Badge>}
        </>
      }
      description={visible(fromSource("catalog", extension.description))}
      actions={
        <>
          {state !== "on" && (
            <Button
              small
              variant={isOpen(extension) ? "primary" : undefined}
              aria-label={t(`extensions:action.${state === "off" ? "turnOnNamed" : "allowNamed"}`, { name })}
              disabled={disabled}
              onClick={props.onAllow}
            >
              {t(`extensions:action.${state === "off" ? "turnOn" : "allow"}`)}
            </Button>
          )}
          {state !== "off" && (
            <Button small aria-label={t("extensions:action.turnOffNamed", { name })} disabled={disabled} onClick={props.onTurnOff}>
              {t("extensions:action.turnOff")}
            </Button>
          )}
          <Button
            small
            aria-label={t("extensions:action.updateNamed", { name })}
            {...working(updating && !asksSource, disabled)}
            onClick={() => void update(null)}
          >
            {t(updating && !asksSource ? "extensions:action.updating" : "extensions:action.update")}
          </Button>
          <Button
            small
            variant="ghost"
            purpose="remove"
            aria-label={t("removeNamed", { name })}
            disabled={disabled}
            onClick={props.onRemove}
          >
            {t("remove")}
          </Button>
        </>
      }
    >
      {asksSource && (
        <form
          className="library-form"
          aria-label={t("extensions:updateFrom.title", { name })}
          onSubmit={(event) => {
            event.preventDefault();
            if (source.trim() !== "") void update(source.trim());
          }}
        >
          <Field label={t("extensions:updateFrom.source")} hint={t("extensions:updateFrom.hint")}>
            {(control) => (
              <div className="row extension-source">
                <Input
                  {...control}
                  value={source}
                  autoComplete="off"
                  spellCheck={false}
                  onChange={(event) => setSource(event.target.value)}
                />
                <Button type="submit" {...working(updating, disabled || source.trim() === "")}>
                  {t(updating ? "extensions:action.updating" : "extensions:action.update")}
                </Button>
              </div>
            )}
          </Field>
        </form>
      )}
      <Unchecked hooks={extension.hooks.after_tool} />
      <Disclosure
        summary={t("extensions:contents.title")}
        open={open}
        onToggle={(event) => setOpen(event.currentTarget.open)}
      >
        <Contents extension={extension} />
      </Disclosure>
    </Entry>
  );
}

/** Hooks that can do everything the user can. */
const programs = (hooks: ExtensionHook[]) => hooks.filter((hook) => hook.wasm === undefined);
/** Hooks that see the tool calls and nothing else. */
const components = (hooks: ExtensionHook[]) => hooks.filter((hook) => hook.wasm !== undefined);

/** Says that the agents of this app do not run what checks results. Nothing takes its place, unlike for calls. */
function Unchecked({ hooks }: { hooks: ExtensionHook[] | undefined }) {
  const t = useTexts();
  if (!hooks?.length) return null;
  return (
    <Notice kind="warn" title={t("extensions:unchecked.title")}>
      {t("extensions:unchecked.text")}
    </Notice>
  );
}

/** Everything the user agrees to, with hidden characters made visible. */
function Contents({ extension }: { extension: Extension }) {
  const t = useTexts();
  const { mcp_servers: servers, profiles, hooks, homepage } = extension;
  const definitions = (values: object) => (
    <CodeBlock wrap tabIndex={0}>
      {visibleFile(JSON.stringify(values, null, 2))}
    </CodeBlock>
  );
  const list = (names: string[]) => names.map(visible).join(", ");
  return (
    <dl className="extension-contents">
      {extension.requires && <Part name={t("extensions:contents.needs")}>{visible(fromSource("catalog", extension.requires))}</Part>}
      {Object.keys(servers).length > 0 && (
        <Part name={t("extensions:contents.servers")}>{definitions(servers)}</Part>
      )}
      {programs(hooks.before_tool).length > 0 && (
        <Part name={t("extensions:contents.beforeTool")}>{definitions(programs(hooks.before_tool))}</Part>
      )}
      {components(hooks.before_tool).length > 0 && (
        <Part name={t("extensions:contents.beforeToolWasm")}>{definitions(components(hooks.before_tool))}</Part>
      )}
      {programs(hooks.after_tool).length > 0 && (
        <Part name={t("extensions:contents.afterTool")}>{definitions(programs(hooks.after_tool))}</Part>
      )}
      {components(hooks.after_tool).length > 0 && (
        <Part name={t("extensions:contents.afterToolWasm")}>{definitions(components(hooks.after_tool))}</Part>
      )}
      {extension.commands.length > 0 && (
        <Part name={t("extensions:contents.commands")}>{list(extension.commands.map((command) => `/${command}`))}</Part>
      )}
      {extension.skills.length > 0 && <Part name={t("extensions:contents.skills")}>{list(extension.skills)}</Part>}
      {Object.keys(profiles).length > 0 && <Part name={t("extensions:contents.profiles")}>{definitions(profiles)}</Part>}
      {extension.prompts.length > 0 && (
        <Part name={t("extensions:contents.prompts")}>{list(extension.prompts)}</Part>
      )}
      {extension.unknown.length > 0 && (
        <Part name={t("extensions:contents.unknown")}>{list(extension.unknown)}</Part>
      )}
      <Part name={t("extensions:contents.folder")}>
        <code>{visible(extension.dir)}</code>
      </Part>
      {homepage && (
        <Part name={t("extensions:contents.homepage")}>
          <Button small variant="ghost" onClick={() => void openLink(homepage)}>
            {visible(homepage)}
          </Button>
        </Part>
      )}
    </dl>
  );
}

const Part = ({ name, children }: { name: string; children: ReactNode }) => (
  <>
    <dt>{name}</dt>
    <dd>{children}</dd>
  </>
);

function InstallForm(props: {
  project: string | null;
  busy: boolean;
  installing: boolean;
  onInstall: (source: string, scope: ExtensionScope) => Promise<boolean>;
}) {
  const t = useTexts();
  const [source, setSource] = useState("");
  const [chosen, setScope] = useState<ExtensionScope>("user");
  const scope = props.project === null ? "user" : chosen;
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (source.trim() !== "" && (await props.onInstall(source.trim(), scope))) setSource("");
  };
  return (
    <Panel small title={t("extensions:elsewhere.title")}>
      <form className="library-form" aria-label={t("extensions:elsewhere.title")} onSubmit={(event) => void submit(event)}>
        <Field
          label={t("extensions:elsewhere.source")}
          hint={t("extensions:elsewhere.hint")}
        >
          {(control) => (
            <div className="row extension-source">
              <Input
                {...control}
                value={source}
                autoComplete="off"
                spellCheck={false}
                onChange={(event) => setSource(event.target.value)}
              />
              <Button
                onClick={async () => {
                  const folder = await chooseExtension();
                  if (folder) setSource(folder);
                }}
              >
                {t("extensions:elsewhere.choose")}
              </Button>
            </div>
          )}
        </Field>
        <div className="row">
          {props.project !== null && (
            <Segment
              label={t("extensions:elsewhere.scope")}
              options={[
                { value: "user", label: t("scope.user") },
                { value: "project", label: t("scope.project") },
              ]}
              value={scope}
              onChange={setScope}
            />
          )}
          <Button
            type="submit"
            purpose="start"
            icon={<PlusIcon />}
            {...working(props.installing, props.busy || source.trim() === "")}
          >
            {t(props.installing ? "extensions:action.installing" : "extensions:action.install")}
          </Button>
        </div>
      </form>
    </Panel>
  );
}
