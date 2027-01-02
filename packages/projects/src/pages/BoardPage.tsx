import {
  ArrowLeftIcon,
  Badge,
  Button,
  Checkbox,
  Comment,
  CommentList,
  Drawer,
  Emblem,
  Field,
  Input,
  KanbanBoard,
  MarkdownEditor,
  Notice,
  PlusIcon,
  Select,
  Textarea,
  TextLink,
  type KanbanCard,
} from "@uxmichael/glut";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  KINDS,
  LANES,
  PRIORITIES,
  type ItemDraft,
  type ItemRef,
  type Kind,
  type Lane,
  type OpenBoard,
  type Priority,
  type WorkItem,
} from "../api.ts";
import { useProjects } from "../context.tsx";
import { useAction, useFailureText, useLoaded } from "../hooks.ts";
import { useDates, useDays, useTexts } from "../texts.ts";
import { Question } from "../parts/Question.tsx";
import { Attachments } from "../parts/Attachments.tsx";
import { Markdown } from "../parts/Markdown.tsx";
import { BoardForm } from "../parts/BoardForm.tsx";
import { Links } from "../parts/Links.tsx";
import { TransferForm } from "../parts/TransferForm.tsx";
import { ITEM_MARKS, MARKS } from "../kinds.tsx";
import { LANE_TONES, PRIORITY_TONES } from "../parts/tones.ts";

/** How often the page asks for the changes of others when the server does not tell them. */
const REFRESH = 10_000;
/** With a connection it still asks once a minute, for what does not count as a change, such as a renamed team. */
const REFRESH_LIVE = 60_000;

type Open =
  | { kind: "item"; number: number }
  | { kind: "new"; lane: Lane }
  | { kind: "settings" }
  /** Leaves the board. */
  | { kind: "elsewhere"; path: string };

/** What an item still waits for; one that is done waits for nothing. */
const blockers = ({ lane, predecessors = [] }: WorkItem) =>
  lane === "done" ? [] : predecessors.filter((before) => before.lane !== "done");

/** The items after a move, as the server orders them. */
export function moved(items: WorkItem[], number: number, lane: Lane, before: number | null): WorkItem[] {
  const item = items.find((other) => other.number === number);
  if (!item || before === number) return items;
  const others = items.filter((other) => other !== item);
  const place = others.findIndex((other) => other.number === before && other.lane === lane);
  others.splice(place < 0 ? others.length : place, 0, { ...item, lane });
  return others;
}

/** A board; `item` is the number of the work item that is open at first. */
export function BoardPage({ id, item: first }: { id: string; item?: number }) {
  const { api, me, live, navigate, boardExtra } = useProjects();
  const t = useTexts();
  const word = useFailureText();
  const { value: board, error, reload, show } = useLoaded(useCallback(() => api.getBoard(id), [api, id]));
  const [open, setOpen] = useState<Open | null>(first ? { kind: "item", number: first } : null);
  /** Where the user wants to go although the drawer has text that is not saved. */
  const [next, setNext] = useState<{ to: Open | null } | null>(null);
  const unsaved = useRef(false);
  const [mine, setMine] = useState(false);
  const [priority, setPriority] = useState<Priority | "">("");
  const [deleting, setDeleting] = useState(false);
  const { failure, run } = useAction();

  // What the page shows, and moves that the server has not confirmed yet.
  const revision = useRef<number | undefined>(undefined);
  revision.current = board?.revision;
  const moving = useRef(0);

  useEffect(() => {
    let asked = Date.now();
    // Something has changed that the page could not show yet.
    let missed = false;
    const load = () => {
      asked = Date.now();
      missed = false;
      reload();
    };
    const isVisible = () => document.visibilityState === "visible";
    const timer = setInterval(() => {
      const pause = live?.isConnected() ? REFRESH_LIVE : REFRESH;
      if (isVisible() && Date.now() - asked >= pause) load();
    }, REFRESH);
    const stop = live?.watch(id, (next) => {
      if (next !== null && revision.current !== undefined && next <= revision.current) return;
      if (!isVisible()) missed = true;
      // The answer might not know the move yet. The page loads the board after it anyway.
      else if (moving.current === 0) load();
    });
    const show = () => isVisible() && missed && load();
    document.addEventListener("visibilitychange", show);
    return () => {
      clearInterval(timer);
      stop?.();
      document.removeEventListener("visibilitychange", show);
    };
  }, [id, live, reload]);

  const go = (to: Open | null) => {
    unsaved.current = false;
    setNext(null);
    setDeleting(false);
    if (to?.kind === "elsewhere") navigate(to.path);
    else setOpen(to);
  };
  const ask = (to: Open | null) => (unsaved.current ? setNext({ to }) : go(to));
  const shown = failure ?? error;

  if (!board) return shown ? <Notice kind="danger" title={word(shown)} /> : null;

  const move = async (number: number, lane: Lane, before: number | null) => {
    show({ ...board, items: moved(board.items, number, lane, before) });
    moving.current++;
    await run(() => api.moveItem(id, number, lane, before));
    moving.current--;
    reload();
  };
  const openLinked = ({ board_id, number }: ItemRef) =>
    ask(
      board_id === id
        ? { kind: "item", number }
        : { kind: "elsewhere", path: `/boards/${board_id}/items/${number}` },
    );
  const duplicate = async (item: WorkItem) => {
    const suffix = t("items.copyOf", { title: "" });
    const title = t("items.copyOf", { title: item.title.slice(0, MAX_TITLE - suffix.length) });
    // The copy starts without links, comments and files.
    const draft = { ...draftOf(item), title, predecessors: undefined, successors: undefined };
    await run(async () => {
      const { number } = await api.createItem(id, "backlog", draft);
      const copy: WorkItem = {
        ...item,
        ...draft,
        predecessors: [],
        successors: [],
        number,
        lane: "backlog",
        author: me.name,
        comments: 0,
        attachments: 0,
        version: 1,
      };
      show({ ...board, items: [...board.items, copy] });
      go({ kind: "item", number });
    });
    reload();
  };
  const cardOf = (item: WorkItem): KanbanCard => ({
    id: String(item.number),
    number: `#${item.number}`,
    kind: (
      <>
        <Badge kind={ITEM_MARKS[item.kind]}>{t(`boards.kind.${item.kind}`)}</Badge>
        {item.priority && (
          <Badge tone={PRIORITY_TONES[item.priority]}>{t(`boards.priority.${item.priority}`)}</Badge>
        )}
      </>
    ),
    title: item.title,
    detail: item.agent ?? item.assignee ?? undefined,
    state:
      blockers(item).length > 0
        ? {
            label: t("items.blockedBy", {
              items: blockers(item)
                .map(({ board_id, board, number }) => (board_id === id ? `#${number}` : `${board} #${number}`))
                .join(", "),
            }),
            tone: "warn",
          }
        : undefined,
    facts: [
      ...(board.milestones ?? []).filter(({ id }) => id === item.milestone_id).map(({ name }) => name),
      ...(item.comments > 0 ? [t("items.comments", { count: item.comments })] : []),
      ...(item.attachments ? [t("items.attachments", { count: item.attachments })] : []),
    ],
  });
  const isShown = (item: WorkItem) =>
    (!mine || item.assignee_id === me.id) && (!priority || item.priority === priority);
  const lanes = LANES.map((lane) => ({
    id: lane,
    title: t(`boards.lane.${lane}`),
    tone: LANE_TONES[lane],
    hint: t(`boards.hint.${lane}`),
    cards: board.items.filter((item) => item.lane === lane && isShown(item)).map(cardOf),
    action: board.work && (lane === "backlog" || lane === "ready") && (
      <Button
        small
        variant="ghost"
        purpose="start"
        icon={<PlusIcon />}
        aria-label={t("items.newIn", { lane: t(`boards.lane.${lane}`) })}
        onClick={() => ask({ kind: "new", lane })}
      >
        {t("items.new")}
      </Button>
    ),
  }));
  const item = open?.kind === "item" ? board.items.find(({ number }) => number === open.number) : undefined;
  const team = board.teams.find(({ id }) => id === board.team_id);
  const discard = next && (
    <Question
      title={t("items.discard")}
      note={t("items.discardNote")}
      yes={t("items.discardYes")}
      no={t("items.discardNo")}
      onYes={() => go(next.to)}
      onNo={() => setNext(null)}
    />
  );

  return (
    <div className="p-page">
      <header className="p-board-head">
        <Emblem {...MARKS.board} />
        <div>
          <TextLink
            accent={MARKS.project.accent}
            icon={<ArrowLeftIcon />}
            onClick={() => navigate(`/projects/${board.project.id}`)}
          >
            {board.project.name}
          </TextLink>
          <h2 className="p-board-title">{board.name}</h2>
        </div>
        {team ? <Badge kind={MARKS.team}>{team.name}</Badge> : <Badge outline>{t("boards.noTeam")}</Badge>}
        <div className="p-row p-board-actions">
          <Checkbox checked={mine} onChange={({ target }) => setMine(target.checked)}>
            {t("boards.mine")}
          </Checkbox>
          {board.agents && (
            <Select
              small
              aria-label={t("boards.priorityFilter")}
              value={priority}
              onChange={({ target }) => setPriority(target.value as Priority | "")}
            >
              <option value="">{t("boards.anyPriority")}</option>
              {PRIORITIES.map((priority) => (
                <option key={priority} value={priority}>
                  {t(`boards.priority.${priority}`)}
                </option>
              ))}
            </Select>
          )}
          {board.manage && (
            <Button small onClick={() => ask({ kind: "settings" })}>
              {t("boards.edit")}
            </Button>
          )}
        </div>
      </header>
      {shown && <Notice kind="danger" title={word(shown)} />}
      {!board.work && <Notice kind="info" title={t("boards.viewOnly")} />}
      {boardExtra?.(board)}
      <KanbanBoard
        label={board.name}
        lanes={lanes}
        value={open?.kind === "item" ? String(open.number) : null}
        onChange={(number) => ask({ kind: "item", number: Number(number) })}
        onMove={
          board.work
            ? (number, lane, before) =>
                void move(Number(number), lane as Lane, before === null ? null : Number(before))
            : undefined
        }
      />
      {open?.kind === "settings" && (
        <Drawer className="p-side" title={t("boards.edit")} onClose={() => ask(null)}>
          <div className="p-stack">
            <BoardForm
              project={board.project.id}
              teams={board.teams}
              board={board}
              onDone={() => {
                go(null);
                reload();
              }}
            />
            {deleting ? (
              <Question
                title={t("boards.deleteQuestion", { name: board.name })}
                note={t("boards.deleteNote")}
                yes={t("boards.delete")}
                onYes={async () => {
                  setDeleting(false);
                  if (await run(() => api.deleteBoard(id))) navigate(`/projects/${board.project.id}`);
                }}
                onNo={() => setDeleting(false)}
              />
            ) : (
              <div className="p-row">
                <Button small variant="danger" onClick={() => setDeleting(true)}>
                  {t("boards.delete")}
                </Button>
              </div>
            )}
          </div>
        </Drawer>
      )}
      {open?.kind === "new" && (
        <Drawer
          className="p-side"
          title={t("items.newTitle")}
          meta={t(`boards.lane.${open.lane}`)}
          onClose={() => ask(null)}
        >
          <div className="p-stack">
            {discard}
            <ItemForm
              board={board}
              item={null}
              onOpen={openLinked}
              onUnsaved={(on) => (unsaved.current = on)}
              onSave={async (draft) => {
                await api.createItem(id, open.lane, draft);
                go(null);
                reload();
              }}
            />
          </div>
        </Drawer>
      )}
      {open?.kind === "item" && (
        <Drawer
          key={open.number}
          className="p-side"
          title={item?.title ?? `#${open.number}`}
          meta={
            item && (
              <>
                #{item.number}
                <Badge kind={ITEM_MARKS[item.kind]}>{t(`boards.kind.${item.kind}`)}</Badge>
                {blockers(item).length > 0 && <Badge tone="warn">{t("items.blocked")}</Badge>}
              </>
            )
          }
          onClose={() => ask(null)}
        >
          {item ? (
            <div className="p-stack">
              {discard}
              <ItemDetails
                board={board}
                item={item}
                onUnsaved={(on) => (unsaved.current = on)}
                onMove={(lane) => void move(item.number, lane, null)}
                onChanged={reload}
                onOpen={openLinked}
                onDuplicate={() => duplicate(item)}
                onDelete={async () => {
                  if (await run(() => api.deleteItem(id, item.number))) go(null);
                  reload();
                }}
              />
            </div>
          ) : (
            <Notice kind="info" title={t("items.gone")} />
          )}
        </Drawer>
      )}
    </div>
  );
}

const MAX_TITLE = 200;
const EMPTY: ItemDraft = { kind: "user_story", title: "", description: "", assignee_id: null };
/** What the form changes; keys that the server does not know stay undefined and are not sent. */
const FIELDS = ["kind", "title", "description", "assignee_id", "milestone_id", "agent", "priority"] as const;
const LINKS = ["predecessors", "successors"] as const;
const draftOf = (item: ItemDraft) =>
  Object.fromEntries([
    ...FIELDS.map((key) => [key, item[key]]),
    ...LINKS.map((key) => [key, item[key]?.map(({ board_id, number }) => ({ board_id, number }))]),
  ]) as unknown as ItemDraft;
const hasSame = (one: ItemDraft, other: ItemDraft, key: (typeof LINKS)[number]) =>
  JSON.stringify(one[key] ?? []) === JSON.stringify(other[key] ?? []);
const isSame = (one: ItemDraft, other: ItemDraft) =>
  FIELDS.every((key) => (one[key] ?? null) === (other[key] ?? null)) && LINKS.every((key) => hasSame(one, other, key));

/** In the list of assignees, to tell programs from the ids of people. */
const AGENT = "agent:";

function ItemForm(props: {
  board: OpenBoard;
  /** null for a new one. */
  item: WorkItem | null;
  /** Shows another work item. */
  onOpen: (item: ItemRef) => void;
  onUnsaved: (on: boolean) => void;
  /** Gets the version that the user has changed. */
  onSave: (draft: ItemDraft, version: number) => Promise<void>;
}) {
  const { board, item, onOpen, onUnsaved, onSave } = props;
  const t = useTexts();
  const formatDay = useDays();
  const word = useFailureText();
  const version = item?.version ?? 0;
  const [base, setBase] = useState({ version, draft: item ? draftOf(item) : EMPTY });
  const [draft, setDraft] = useState(base.draft);
  const [saving, setSaving] = useState(false);
  const { failure, run } = useAction();
  const changed = !isSame(draft, base.draft);
  // Somebody else's change appears by itself, but never over text of the user. Links change without a new version when
  // they are made at the other item.
  const isNews = item && (version > base.version || (version === base.version && !isSame(draftOf(item), base.draft)));
  if (isNews && !changed && !saving) {
    const draft = draftOf(item);
    setBase({ version, draft });
    setDraft(draft);
  }
  const update = (change: Partial<ItemDraft>) => {
    const next = { ...draft, ...change };
    setDraft(next);
    onUnsaved(!isSame(next, base.draft));
  };
  const save = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    // Only links that the user has changed, or those that others have made meanwhile would be lost.
    const sent = { ...draft };
    for (const key of LINKS) if (hasSame(draft, base.draft, key)) delete sent[key];
    if (await run(() => onSave(sent, base.version))) {
      setBase({ version: base.version + 1, draft });
      onUnsaved(false);
    }
    setSaving(false);
  };
  const own = (path: string) => failure?.issues.find((issue) => issue.path === path)?.message;
  const everybody = [...board.teams.flatMap(({ members }) => members), ...board.roles];
  const people = new Map(everybody.filter(({ active }) => active).map(({ id, name }) => [id, name]));
  // An item can have one that the board did not know when the page loaded.
  const agents = [...new Set([...(board.agents ?? []), ...(draft.agent ? [draft.agent] : [])])];
  const assign = (value: string) => {
    const agent = value.startsWith(AGENT) ? value.slice(AGENT.length) : null;
    update({ assignee_id: agent ? null : value || null, ...(board.agents && { agent }) });
  };
  const hasLeft = draft.assignee_id !== null && !people.has(draft.assignee_id);

  return (
    <form className="p-stack" onSubmit={(event) => void save(event)}>
      {failure && failure.code !== "invalid" && <Notice kind="danger" title={word(failure)} />}
      <Field label={t("items.title")} error={own("title")}>
        {(control) => (
          <Input
            {...control}
            required
            autoFocus={!item}
            maxLength={MAX_TITLE}
            value={draft.title}
            onChange={({ target }) => update({ title: target.value })}
          />
        )}
      </Field>
      <Field label={t("items.description")} error={own("description")}>
        {(control) => (
          <MarkdownEditor
            {...control}
            rows={10}
            maxLength={20000}
            placeholder={t("items.descriptionExample")}
            readOnly={!board.work}
            value={draft.description}
            onChange={(description) => update({ description })}
            preview={(text) => <Markdown text={text} lines />}
          />
        )}
      </Field>
      <div className="p-pair">
        <Field label={t("items.kind")}>
          {(control) => (
            <Select {...control} value={draft.kind} onChange={({ target }) => update({ kind: target.value as Kind })}>
              {KINDS.map((kind) => (
                <option key={kind} value={kind}>
                  {t(`boards.kind.${kind}`)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field
          label={t("items.assignee")}
          hint={draft.agent ? t("items.agentHint", { name: draft.agent }) : undefined}
          error={own("assignee_id") ?? own("agent")}
        >
          {(control) => (
            <Select
              {...control}
              value={draft.agent ? AGENT + draft.agent : (draft.assignee_id ?? "")}
              onChange={({ target }) => assign(target.value)}
            >
              <option value="">{t("items.nobody")}</option>
              {agents.length > 0 && (
                <optgroup label={t("items.agents")}>
                  {agents.map((agent) => (
                    <option key={agent} value={AGENT + agent}>
                      {agent}
                    </option>
                  ))}
                </optgroup>
              )}
              <optgroup label={t("items.people")}>
                {[...people].map(([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </optgroup>
              {hasLeft && <option value={draft.assignee_id!}>{t("items.left", { name: item?.assignee ?? "" })}</option>}
            </Select>
          )}
        </Field>
      </div>
      {board.agents && (
        <Field label={t("items.priority")} error={own("priority")}>
          {(control) => (
            <Select
              {...control}
              value={draft.priority ?? ""}
              onChange={({ target }) => update({ priority: (target.value || null) as Priority | null })}
            >
              <option value="">{t("items.noPriority")}</option>
              {PRIORITIES.map((priority) => (
                <option key={priority} value={priority}>
                  {t(`items.priorityLong.${priority}`)}
                </option>
              ))}
            </Select>
          )}
        </Field>
      )}
      {!!board.milestones?.length && (
        <Field label={t("milestones.one")} error={own("milestone_id")}>
          {(control) => (
            <Select
              {...control}
              value={draft.milestone_id ?? ""}
              onChange={({ target }) => update({ milestone_id: target.value || null })}
            >
              <option value="">{t("milestones.noneChosen")}</option>
              {board.milestones!
                .filter(({ id, reached_at }) => !reached_at || id === draft.milestone_id)
                .map(({ id, name, due }) => (
                  <option key={id} value={id}>
                    {due ? t("milestones.until", { name, day: formatDay(due) }) : name}
                  </option>
                ))}
            </Select>
          )}
        </Field>
      )}
      {board.candidates &&
        LINKS.map((key) => (
          <Links
            key={key}
            label={t(`items.${key}`)}
            hint={t(`items.${key}Hint`)}
            error={own(key)}
            board={board}
            value={draft[key] ?? []}
            known={[...(item?.predecessors ?? []), ...(item?.successors ?? []), ...board.candidates!]}
            // An item is on one side only, and never linked to itself.
            taken={[
              ...(draft.predecessors ?? []),
              ...(draft.successors ?? []),
              ...(item ? [{ board_id: board.id, number: item.number }] : []),
            ]}
            onChange={(links) => update({ [key]: links })}
            onOpen={onOpen}
          />
        ))}
      {(!item || changed) && (
        <div className="p-row p-row--end">
          <Button type="submit" variant="primary" state={saving ? "loading" : undefined}>
            {saving ? t("saving") : t(item ? "save" : "items.create")}
          </Button>
        </div>
      )}
    </form>
  );
}

function ItemDetails(props: {
  board: OpenBoard;
  item: WorkItem;
  onUnsaved: (on: boolean) => void;
  onMove: (lane: Lane) => void;
  onChanged: () => void;
  /** Shows another work item. */
  onOpen: (item: ItemRef) => void;
  onDuplicate: () => Promise<void>;
  onDelete: () => Promise<void>;
}) {
  const { board, item, onUnsaved, onMove, onChanged, onOpen, onDuplicate, onDelete } = props;
  const { api, me, navigate } = useProjects();
  const formatDate = useDates();
  const t = useTexts();
  const word = useFailureText();
  const comments = useLoaded(useCallback(() => api.listComments(board.id, item.number), [api, board.id, item.number]));
  // Comments of others appear when the board knows of more.
  const { reload: reloadComments } = comments;
  const known = useRef(item.comments);
  useEffect(() => {
    if (known.current !== item.comments) reloadComments();
    known.current = item.comments;
  }, [item.comments, reloadComments]);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [transferring, setTransferring] = useState(false);
  const [duplicating, setDuplicating] = useState(false);
  const { failure, run } = useAction();
  // Form and comment are separate, but closing the drawer would lose either.
  const parts = useRef({ form: false, comment: false });
  const [unsaved, setUnsaved] = useState(false);
  const note = (part: "form" | "comment", on: boolean) => {
    parts.current[part] = on;
    setUnsaved(parts.current.form || parts.current.comment);
    onUnsaved(parts.current.form || parts.current.comment);
  };
  const send = async (event: FormEvent) => {
    event.preventDefault();
    setSending(true);
    if (await run(() => api.addComment(board.id, item.number, text))) {
      setText("");
      note("comment", false);
      onChanged();
    }
    setSending(false);
  };
  const shown = failure ?? comments.error;

  return (
    <>
      <Field label={t("items.lane")}>
        {(control) => (
          <Select {...control} disabled={!board.work} value={item.lane} onChange={({ target }) => onMove(target.value as Lane)}>
            {LANES.map((lane) => (
              <option key={lane} value={lane}>
                {t(`boards.lane.${lane}`)}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <fieldset className="p-choices" disabled={!board.work}>
        <ItemForm
          board={board}
          item={item}
          onOpen={onOpen}
          onUnsaved={(on) => note("form", on)}
          onSave={async (draft, version) => {
            await api.updateItem(board.id, item.number, version, draft);
            onChanged();
          }}
        />
      </fieldset>
      {board.agents && (
        <Attachments
          board={board.id}
          number={item.number}
          count={item.attachments ?? 0}
          work={board.work}
          onChanged={onChanged}
        />
      )}
      <section className="p-stack">
        <h3 className="p-title">{t("items.commentsTitle")}</h3>
        {shown && <Notice kind="danger" title={word(shown)} />}
        {comments.value?.length === 0 && <p className="p-muted">{t("items.noComments")}</p>}
        {!!comments.value?.length && (
          <CommentList>
            {comments.value.map((comment) => (
              <Comment
                key={comment.id}
                author={comment.author ?? t("items.formerUser")}
                tone={comment.author_id === me.id ? "own" : undefined}
                time={formatDate(comment.created_at)}
                dateTime={comment.created_at}
              >
                <p className="p-written">{comment.text}</p>
              </Comment>
            ))}
          </CommentList>
        )}
        {board.work && (
          <form className="p-stack" onSubmit={(event) => void send(event)}>
            <Field label={t("items.comment")}>
              {(control) => (
                <Textarea
                  {...control}
                  rows={3}
                  maxLength={20000}
                  value={text}
                  onChange={({ target }) => {
                    setText(target.value);
                    note("comment", target.value.trim() !== "");
                  }}
                />
              )}
            </Field>
            <div className="p-row p-row--end">
              <Button
                type="submit"
                purpose="start"
                small
                state={sending ? "loading" : undefined}
                disabled={!sending && text.trim() === ""}
              >
                {t(sending ? "items.sending" : "items.send")}
              </Button>
            </div>
          </form>
        )}
      </section>
      {board.work && (
        <section className="p-stack">
          <div className="p-row">
            <Button
              small
              disabled={unsaved}
              state={duplicating ? "loading" : undefined}
              onClick={async () => {
                setDuplicating(true);
                await onDuplicate();
                setDuplicating(false);
              }}
            >
              {t("items.duplicate")}
            </Button>
            {board.candidates && (
              <Button small disabled={unsaved || transferring} onClick={() => setTransferring(true)}>
                {t("items.transfer")}
              </Button>
            )}
          </div>
          {unsaved && <p className="p-muted">{t("items.saveFirst")}</p>}
          {transferring && !unsaved && (
            <TransferForm
              board={board}
              number={item.number}
              onDone={(to, number) => navigate(`/boards/${to}/items/${number}`)}
              onCancel={() => setTransferring(false)}
            />
          )}
        </section>
      )}
      {deleting ? (
        <Question
          title={t("items.deleteQuestion", { title: item.title })}
          note={t("items.deleteNote")}
          yes={t("items.delete")}
          onYes={() => void onDelete()}
          onNo={() => setDeleting(false)}
        />
      ) : (
        <div className="p-row p-item-foot">
          <p className="p-muted">
            {t("items.created", { name: item.author ?? t("items.formerUser"), date: formatDate(item.created_at) })}
          </p>
          {board.work && (
            <Button small variant="ghost" purpose="remove" onClick={() => setDeleting(true)}>
              {t("items.delete")}
            </Button>
          )}
        </div>
      )}
    </>
  );
}
