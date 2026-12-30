import { Button, FileActions, FileDrop, FileList, FileName, Notice } from "@uxmichael/glut";
import { useCallback, useEffect, useRef, useState } from "react";
import { MAX_ATTACHMENT, type Attachment } from "../api.ts";
import { useProjects } from "../context.tsx";
import { downloadFile, readFile, sizeText } from "../files.ts";
import { useAction, useFailureText, useLoaded } from "../hooks.ts";
import { useDates, useTexts } from "../texts.ts";
import { Question } from "./Question.tsx";

/** The files at a work item. `count` is what the board knows, so that files of others appear. */
export function Attachments(props: {
  board: string;
  number: number;
  count: number;
  /** Whether the user may add and delete files. */
  work: boolean;
  onChanged: () => void;
}) {
  const { board, number, count, work, onChanged } = props;
  const { api, language, saveFile = downloadFile } = useProjects();
  const t = useTexts();
  const word = useFailureText();
  const formatDate = useDates();
  const { value, error, reload } = useLoaded(
    useCallback(() => api.listAttachments(board, number), [api, board, number]),
  );
  const known = useRef(count);
  useEffect(() => {
    if (known.current !== count) reload();
    known.current = count;
  }, [count, reload]);
  const [adding, setAdding] = useState(false);
  /** The names of those that the server would not take. */
  const [refused, setRefused] = useState<string[]>([]);
  const [saving, setSaving] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Attachment | null>(null);
  const { failure, run } = useAction();

  const add = async (files: File[]) => {
    const fits = ({ size }: File) => size > 0 && size <= MAX_ATTACHMENT;
    setRefused(files.filter((file) => !fits(file)).map(({ name }) => name));
    setAdding(true);
    await run(async () => {
      for (const file of files.filter(fits)) await api.addAttachment(board, number, file.name, await readFile(file));
    });
    setAdding(false);
    // Also after a failure: those before it are there.
    reload();
    onChanged();
  };
  const save = async ({ id }: Attachment) => {
    setSaving(id);
    await run(async () => {
      const { name, content } = await api.getAttachment(board, number, id);
      await saveFile(name, content);
    });
    setSaving(null);
  };
  const remove = async ({ id }: Attachment) => {
    setDeleting(null);
    await run(() => api.deleteAttachment(board, number, id));
    reload();
    onChanged();
  };
  const shown = failure ?? error;

  return (
    <section className="p-stack">
      <h3 className="p-title">{t("files.title")}</h3>
      {shown && <Notice kind="danger" title={word(shown)} />}
      {refused.length > 0 && <Notice kind="warn" title={t("files.refused", { names: refused.join(", ") })} />}
      {value?.length === 0 && !work && <p className="p-muted">{t("files.none")}</p>}
      {!!value?.length && (
        <FileList aria-label={t("files.title")}>
          {value.map((file) => (
            <li key={file.id}>
              <FileName
                name={file.name}
                detail={t("files.added", {
                  name: file.author ?? t("items.formerUser"),
                  date: formatDate(file.created_at),
                })}
              />
              <FileActions size={sizeText(file.bytes, language)}>
                <Button
                  small
                  variant="ghost"
                  aria-label={t("files.saveNamed", { name: file.name })}
                  state={saving === file.id ? "loading" : undefined}
                  onClick={() => void save(file)}
                >
                  {t("files.save")}
                </Button>
                {work && (
                  <Button
                    small
                    variant="ghost"
                    purpose="remove"
                    aria-label={t("files.deleteNamed", { name: file.name })}
                    onClick={() => setDeleting(file)}
                  >
                    {t("files.delete")}
                  </Button>
                )}
              </FileActions>
            </li>
          ))}
        </FileList>
      )}
      {deleting && (
        <Question
          title={t("files.deleteQuestion", { name: deleting.name })}
          note={t("files.deleteNote")}
          yes={t("files.deleteYes")}
          onYes={() => void remove(deleting)}
          onNo={() => setDeleting(null)}
        />
      )}
      {work && (
        <FileDrop busy={adding} hint={t("files.hint")} onFiles={(files) => void add(files)}>
          {t(adding ? "files.adding" : "files.add")}
        </FileDrop>
      )}
    </section>
  );
}
