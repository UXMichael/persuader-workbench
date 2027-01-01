// What the agents know beyond the code: their memory, which are short notes, and the documents of persuader-servers
// (TopicsView.tsx). The notes are read again when the view opens and after each answer, which may add some.
import { Badge, Button, Disclosure, Field, Input, Notice, PlusIcon, Segment, Textarea } from "@uxmichael/glut";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { Agent } from "./agent";
import {
  clearNotes,
  confirmDelete,
  deleteNote,
  listNotes,
  readNote,
  searchNotes,
  writeNote,
  type Note,
  type NoteText,
  type Scope,
} from "./api";
import { visible } from "./chat";
import { t, useTexts } from "./i18n";
import { useSettings } from "./settings";
import { TopicsView } from "./TopicsView";

const scopeOptions = () =>
  (["project", "user"] as const).map((value) => ({ value, label: t(`scope.${value}`) }));

/** Runs requests one at a time and keeps the reason when one fails. */
function useRequests() {
  const [running, setRunning] = useState(false);
  /** What the user has started, for the button that shows it. */
  const [doing, setDoing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const run = useCallback(async (request: () => Promise<void>, what: string | null = null) => {
    setRunning(true);
    setDoing(what);
    setError(null);
    try {
      await request();
      return true;
    } catch (reason) {
      setError(String(reason));
      return false;
    } finally {
      setRunning(false);
      setDoing(null);
    }
  }, []);
  return { running, doing, error, run };
}

function Search(props: {
  label: string;
  disabled: boolean;
  searching: boolean;
  onSearch: (query: string) => void;
  /** Set while results are shown. */
  onReset?: () => void;
}) {
  const t = useTexts();
  const [query, setQuery] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (query.trim() !== "") props.onSearch(query);
  };
  return (
    <form className="row search" role="search" onSubmit={submit}>
      <Input
        type="search"
        aria-label={props.label}
        placeholder={props.label}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      <Button
        type="submit"
        state={props.searching ? "loading" : undefined}
        disabled={!props.searching && (props.disabled || query.trim() === "")}
      >
        {t(props.searching ? "searching" : "search")}
      </Button>
      {props.onReset && (
        <Button
          variant="ghost"
          onClick={() => {
            setQuery("");
            props.onReset!();
          }}
        >
          {t("knowledge:search.showAll")}
        </Button>
      )}
    </form>
  );
}

function NoteForm(props: {
  /** The note to change; without one a new note is written. */
  note?: Note & NoteText;
  disabled: boolean;
  saving: boolean;
  onSave: (scope: Scope, text: NoteText) => void;
  onCancel: () => void;
}) {
  const t = useTexts();
  const { note } = props;
  const [scope, setScope] = useState<Scope>(note?.scope ?? "project");
  const [description, setDescription] = useState(note?.description ?? "");
  const [text, setText] = useState(note?.text ?? "");
  return (
    <form
      className="note-form"
      aria-label={note ? t("editNamed", { name: visible(note.name) }) : t("knowledge:note.new")}
      onSubmit={(event) => {
        event.preventDefault();
        props.onSave(scope, { description, text });
      }}
    >
      {!note && <Segment options={scopeOptions()} label={t("knowledge:note.scope")} value={scope} onChange={setScope} />}
      <Field label={t("knowledge:note.description")} hint={t("knowledge:note.descriptionHint")}>
        {(control) => (
          <Input
            {...control}
            autoFocus
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
        )}
      </Field>
      <Field label={t("knowledge:note.text")} hint={t("knowledge:note.textHint")}>
        {(control) => (
          <Textarea
            {...control}
            rows={6}
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
        )}
      </Field>
      <div className="row">
        <Button
          type="submit"
          variant="primary"
          state={props.saving ? "loading" : undefined}
          disabled={!props.saving && (props.disabled || description.trim() === "" || text.trim() === "")}
        >
          {t(props.saving ? "saving" : "knowledge:note.save")}
        </Button>
        <Button variant="ghost" onClick={props.onCancel}>
          {t("cancel")}
        </Button>
      </div>
    </form>
  );
}

function NoteEntry(props: {
  project: string;
  note: Note;
  disabled: boolean;
  onEdit: (note: Note & NoteText) => void;
  onDelete: (note: Note) => void;
}) {
  const t = useTexts();
  const { project, note, disabled } = props;
  const [content, setContent] = useState<NoteText | null>(null);
  const [error, setError] = useState<string | null>(null);
  const name = visible(note.name);
  return (
    <Disclosure
      summary={
        <>
          {visible(note.description)} <Badge outline>{t(`scope.${note.scope}`)}</Badge>
        </>
      }
      onToggle={(event) => {
        if (!event.currentTarget.open) return setContent(null);
        setError(null);
        readNote(project, note).then(setContent, (reason) => setError(String(reason)));
      }}
    >
      <p className="origin">{visible(note.path)}</p>
      {error && <p className="error">{error}</p>}
      {content && <p className="note-text">{visible(content.text)}</p>}
      <div className="row">
        <Button
          small
          aria-label={t("editNamed", { name })}
          disabled={disabled || !content}
          onClick={() => content && props.onEdit({ ...note, ...content })}
        >
          {t("edit")}
        </Button>
        <Button
          small
          variant="ghost"
          purpose="remove"
          aria-label={t("deleteNamed", { name })}
          disabled={disabled}
          onClick={() => props.onDelete(note)}
        >
          {t("delete")}
        </Button>
      </div>
    </Disclosure>
  );
}

function Notes(props: {
  /** The folder in which the agents work. */
  project: string;
  /** Whether the user sees them. */
  active: boolean;
  /** An agent may be writing some, so they are read again when it is done. */
  busy: boolean;
}) {
  const { project, active, busy } = props;
  const t = useTexts();
  const [notes, setNotes] = useState<Note[] | undefined>(undefined);
  const [enabled, setEnabled] = useState(true);
  const [found, setFound] = useState<Note[] | null>(null);
  const [form, setForm] = useState<"new" | (Note & NoteText) | null>(null);
  const { running, doing, error, run } = useRequests();
  const disabled = running;

  const load = useCallback(async () => {
    const next = await listNotes(project);
    setNotes(next.notes);
    setEnabled(next.enabled);
    setFound(null);
  }, [project]);
  useEffect(() => {
    if (active) void run(load);
  }, [active, busy, load, run]);

  const shown = found ?? notes ?? [];
  const clear = async (scope: Scope) => {
    const names = (notes ?? []).filter((note) => note.scope === scope).map(({ name }) => name);
    const what = t(`knowledge:note.clear.${scope}`, { count: names.length });
    if (!(await confirmDelete(what))) return;
    await run(async () => {
      try {
        await clearNotes(project, scope, names);
      } finally {
        await load();
      }
    });
  };
  return (
    <>
      <p className="description">
        {t("knowledge:note.intro")}
      </p>
      {!enabled && (
        <Notice kind="info" title={t("knowledge:note.off")}>
          {t("knowledge:note.offHint")}
        </Notice>
      )}
      {error && (
        <Notice kind="danger" title={t("failed")}>
          {error}
        </Notice>
      )}
      {form ? (
        <NoteForm
          key={form === "new" ? "new" : `${form.scope}/${form.name}`}
          note={form === "new" ? undefined : form}
          disabled={disabled}
          saving={doing === "save"}
          onCancel={() => setForm(null)}
          onSave={async (scope, text) => {
            const name = form === "new" ? null : form.name;
            const saved = await run(async () => {
              await writeNote(project, scope, name, text);
              await load();
            }, "save");
            if (saved) setForm(null);
          }}
        />
      ) : (
        <Button variant="primary" purpose="start" icon={<PlusIcon />} onClick={() => setForm("new")}>
          {t("knowledge:note.new")}
        </Button>
      )}
      <Search
        label={t("knowledge:note.search")}
        searching={doing === "search"}
        disabled={disabled}
        onSearch={(query) => void run(async () => setFound(await searchNotes(project, query)), "search")}
        onReset={found ? () => setFound(null) : undefined}
      />
      {found && (
        <p className="origin" role="status">
          {found.length === 0 ? t("knowledge:search.nothing") : t("knowledge:search.found", { total: found.length })}
        </p>
      )}
      {notes?.length === 0 && <p className="origin">{t("knowledge:note.empty")}</p>}
      <div className="entries">
        {shown.map((note) => (
          <NoteEntry
            project={project}
            key={`${note.scope}/${note.name}/${note.description}`}
            note={note}
            disabled={disabled}
            onEdit={setForm}
            onDelete={async (note) => {
              if (!(await confirmDelete(visible(note.name)))) return;
              await run(async () => {
                await deleteNote(project, note);
                await load();
              });
            }}
          />
        ))}
      </div>
      {!found && (
        <div className="row">
          {(["project", "user"] as const)
            .filter((scope) => notes?.some((note) => note.scope === scope))
            .map((scope) => (
              <Button
                key={scope}
                small
                variant="ghost"
                purpose="remove"
                disabled={disabled}
                onClick={() => void clear(scope)}
              >
                {t(`knowledge:note.clearAll.${scope}`)}
              </Button>
            ))}
        </div>
      )}
    </>
  );
}

/** Stays mounted while hidden, so that a half-written note is not lost. */
export function KnowledgeView(props: {
  agent: Agent;
  workspace: string;
  /** Where the task works: the workspace or a worktree of it. */
  folder: string;
  hidden: boolean;
}) {
  const { agent, workspace, folder, hidden } = props;
  const t = useTexts();
  const { settings } = useSettings();
  const [tab, setTab] = useState<"notes" | "topics">("notes");
  return (
    <main className="knowledge" hidden={hidden}>
      <Segment
        label={t("knowledge:kind")}
        options={[
          { value: "notes", label: t("knowledge:notes") },
          { value: "topics", label: t("knowledge:documents") },
        ]}
        value={tab}
        onChange={setTab}
      />
      <section aria-label={t("knowledge:notes")} hidden={tab !== "notes"}>
        <Notes key={folder} project={folder} active={!hidden && tab === "notes"} busy={agent.busy} />
      </section>
      <section aria-label={t("knowledge:documents")} hidden={tab !== "topics"}>
        <TopicsView
          project={folder}
          assigned={settings.workspaceProjects[workspace]}
          active={!hidden && tab === "topics"}
        />
      </section>
    </main>
  );
}
