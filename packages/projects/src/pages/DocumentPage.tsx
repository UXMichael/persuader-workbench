import { ArrowLeftIcon, Button, Field, Notice, Panel, Segment, Textarea, TextLink } from "@uxmichael/glut";
import { useCallback, useState, type FormEvent } from "react";
import type { DocumentDecision, DocumentPage as Page } from "../api.ts";
import { template, useArtefacts } from "../artefacts.ts";
import { useProjects } from "../context.tsx";
import { useAction, useFailureText, useLoaded } from "../hooks.ts";
import { MARKS } from "../kinds.tsx";
import { useNews } from "../news.ts";
import { DocumentBadges } from "../parts/Documents.tsx";
import { Markdown } from "../parts/Markdown.tsx";
import { Question } from "../parts/Question.tsx";
import { useDates, useTexts } from "../texts.ts";

/** One document of a unit: read, write, submit and approve it. `back` is the address of all its documents. */
export function DocumentPage({ unit, artefact, back }: { unit: string; artefact: string; back: string }) {
  const { api, navigate } = useProjects();
  const t = useTexts();
  const word = useFailureText();
  const date = useDates();
  const text = useArtefacts()(artefact);
  const { value: page, error, reload } = useLoaded(
    useCallback(() => api.getDocument(unit, artefact), [api, unit, artefact]),
  );
  useNews(reload);
  const [editing, setEditing] = useState(false);
  const [deciding, setDeciding] = useState<DocumentDecision | null>(null);
  const [shownText, setShownText] = useState<"current" | "approved">("current");
  if (!page) return error ? <Notice kind="danger" title={word(error)} /> : null;

  const { document, log } = page;
  const state = document?.state;
  // Only then are there two texts.
  const isNewer = document?.approved_version != null && document.approved_version !== document.version;
  const content = isNewer && shownText === "approved" ? page.approved_content : page.content;
  const decisions: DocumentDecision[] = log
    ? []
    : [
        ...(page.can_approve && state === "submitted" ? (["approve", "return"] as const) : []),
        ...(page.can_write && state === "draft" && page.content.trim() !== "" ? (["submit"] as const) : []),
        ...(page.can_approve && page.required && (!state || state === "draft") ? (["waive"] as const) : []),
      ];

  return (
    <div className="p-page">
      <TextLink className="p-back" icon={<ArrowLeftIcon />} disabled={editing} onClick={() => navigate(back)}>
        {t("documents.back")}
      </TextLink>
      <Panel
        kind={MARKS.document}
        title={text.title}
        subtitle={text.purpose}
        actions={
          <div className="p-row">
            {page.can_write && !editing && (
              <Button
                variant={document ? undefined : "primary"}
                purpose={document ? undefined : "start"}
                onClick={() => {
                  setDeciding(null);
                  setEditing(true);
                }}
              >
                {document ? t("documents.edit") : t("documents.start")}
              </Button>
            )}
          </div>
        }
      >
        <div className="p-stack">
          {error && <Notice kind="danger" title={word(error)} />}
          <div className="p-row">
            <DocumentBadges artefact={page} />
            {document && document.version > 0 && (
              <span className="p-muted">
                {t("documents.changed", {
                  version: document.version,
                  name: document.author ?? t("documents.formerUser"),
                  date: date(document.updated_at),
                })}
              </span>
            )}
          </div>
          {document?.approved_version != null && document.approved_at && (
            <p className="p-muted">
              {t("documents.approvedBy", {
                version: document.approved_version,
                name: document.approver ?? t("documents.formerUser"),
                date: date(document.approved_at),
              })}
            </p>
          )}
          {editing ? (
            <Editor
              unit={unit}
              page={page}
              start={document && page.content !== "" ? page.content : template(text, log)}
              onClose={() => setEditing(false)}
              onSaved={() => {
                setEditing(false);
                setShownText("current");
                reload();
              }}
            />
          ) : (
            <>
              {decisions.length > 0 && !deciding && (
                <div className="p-row">
                  {decisions.map((decision, index) => (
                    <Button
                      key={decision}
                      small
                      variant={decision === "waive" ? "ghost" : index === 0 ? "primary" : undefined}
                      onClick={() => setDeciding(decision)}
                    >
                      {t(`documents.${decision}`)}
                    </Button>
                  ))}
                </div>
              )}
              {deciding && (
                <DecisionForm
                  key={deciding}
                  unit={unit}
                  page={page}
                  decision={deciding}
                  onClose={() => setDeciding(null)}
                  onDone={() => {
                    setDeciding(null);
                    reload();
                  }}
                />
              )}
              {isNewer && (
                <>
                  <Notice kind="info" title={t("documents.newer")} />
                  <Segment
                    label={t("documents.choice")}
                    options={[
                      { value: "current", label: t("documents.current") },
                      { value: "approved", label: t("documents.approvedText") },
                    ]}
                    value={shownText}
                    onChange={setShownText}
                  />
                </>
              )}
              {content.trim() === "" ? (
                <p className="p-muted">{t("documents.empty")}</p>
              ) : (
                <Markdown text={content} />
              )}
            </>
          )}
        </div>
      </Panel>
    </div>
  );
}

function Editor(props: { unit: string; page: Page; start: string; onClose: () => void; onSaved: () => void }) {
  const { unit, onClose, onSaved } = props;
  // The page goes on with the changes of others. Saving over them must fail instead of undoing them.
  const [{ page, start }] = useState(props);
  const { api } = useProjects();
  const t = useTexts();
  const word = useFailureText();
  const [content, setContent] = useState(start);
  const [view, setView] = useState<"write" | "preview">("write");
  const [leaving, setLeaving] = useState(false);
  const [saving, setSaving] = useState(false);
  const { failure, run } = useAction();
  const save = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    const version = page.document?.version ?? 0;
    if (await run(() => api.writeDocument(unit, page.artefact, version, content))) onSaved();
    else setSaving(false);
  };
  return (
    <form className="p-stack" onSubmit={(event) => void save(event)}>
      {failure && <Notice kind="danger" title={word(failure)} />}
      {leaving && (
        <Question
          title={t("documents.discard")}
          note={t("documents.discardNote")}
          yes={t("documents.discardYes")}
          no={t("documents.discardNo")}
          onYes={onClose}
          onNo={() => setLeaving(false)}
        />
      )}
      <Segment
        label={t("documents.view")}
        options={[
          { value: "write", label: t("documents.write") },
          { value: "preview", label: t("documents.preview") },
        ]}
        value={view}
        onChange={setView}
      />
      {view === "write" ? (
        <Field label={t("documents.text")}>
          {(control) => (
            <Textarea
              {...control}
              code
              autoFocus
              rows={24}
              maxLength={200000}
              value={content}
              onChange={({ target }) => setContent(target.value)}
            />
          )}
        </Field>
      ) : (
        <Markdown text={content} />
      )}
      <div className="p-row p-row--end">
        <Button onClick={() => (content === start ? onClose() : setLeaving(true))}>{t("cancel")}</Button>
        <Button type="submit" variant="primary" state={saving ? "loading" : undefined}>
          {saving ? t("saving") : t("save")}
        </Button>
      </div>
    </form>
  );
}

function DecisionForm(props: {
  unit: string;
  page: Page;
  decision: DocumentDecision;
  onClose: () => void;
  onDone: () => void;
}) {
  const { unit, decision, onClose, onDone } = props;
  // What the user decides about is the version they have seen, not one that came in the meantime.
  const [page] = useState(props.page);
  const { api } = useProjects();
  const t = useTexts();
  const word = useFailureText();
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const { failure, run } = useAction();
  const needsReason = decision === "return" || decision === "waive";
  const version = page.document?.version ?? 0;
  const noteError = failure?.issues.find(({ path }) => path === "note")?.message;
  const save = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    if (await run(() => api.decideDocument(unit, page.artefact, version, decision, note))) onDone();
    else setSaving(false);
  };
  return (
    <form className="p-stack p-decision" onSubmit={(event) => void save(event)}>
      {failure && !noteError && <Notice kind="danger" title={word(failure)} />}
      <p className="p-written">{t(`documents.${decision}Note`, { version })}</p>
      <Field
        label={needsReason ? t("steps.reason") : t("steps.note")}
        hint={needsReason ? t("steps.reasonHint") : t("steps.noteHint")}
        error={noteError}
      >
        {(control) => (
          <Textarea
            {...control}
            autoFocus
            rows={3}
            required={needsReason}
            maxLength={20000}
            value={note}
            onChange={({ target }) => setNote(target.value)}
          />
        )}
      </Field>
      <div className="p-row p-row--end">
        <Button onClick={onClose}>{t("cancel")}</Button>
        <Button type="submit" variant="primary" state={saving ? "loading" : undefined}>
          {saving ? t("saving") : t(`documents.${decision}`)}
        </Button>
      </div>
    </form>
  );
}
